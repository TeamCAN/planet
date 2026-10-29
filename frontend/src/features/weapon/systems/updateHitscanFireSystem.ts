import { resolveAimRay, type ScreenAim } from "@/features/weapon/screenAim";
import { useProgressionStore } from '@/features/progression/useProgressionStore';
import { pendingHits } from "@/features/weapon/pendingHits";
import type { World } from "koota";
import * as THREE from "three";
import { type World as RapierWorld } from "@dimforge/rapier3d-compat";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { getHitFeelSettings } from "@/features/weapon/hitFeelSettings";
import {
  HitscanHit,
  toHitscanTargetCandidatePayload,
  type HitscanTargetCandidate,
} from "@/core/events/HitscanHit";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { TargetDummyRef } from "@/core/traits/TargetDummyRef";
import { WeaponRef } from "@/core/traits/WeaponRef";
import { canPerformNetworkActivity, useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { useWeaponFxStore } from "@/features/weapon/stores/useWeaponFxStore";
import { getHeldWeaponMuzzleWorldPosition } from "@/features/weapon/weaponMuzzle";
import { startMovementBurst } from "@/features/player/movementBurst";
import { showLiveLaserBeam } from "@/features/weapon/liveLaserBeam";
import { SECONDARY_GAUGE } from "@/features/weapon/systems/updateSecondaryGaugeSystem";
import { getSecondaryWeaponDef, getSecondaryWeaponId, getWeaponDef, getWeaponRecoilSettings, isFirearmWeaponDefinition, isFirearmWeaponId } from "@/features/weapon/weaponDefs";
import { canReloadAmmo } from "@/features/weapon/weaponAmmo";
import { addCameraRecoil } from "@/features/camera/cameraInputBuffer";
import { sound } from "@/features/audio/sound";
import { PATH_TUNING, pathRank } from "@/features/progression/catalog";
import { findLaserFocusTarget } from "@/features/weapon/laserFocus";

const EMPTY_CLICK_MS = 260;
const KATANA_DASH_MS = 160;
const SURFACE_HIT_MEMBERSHIP = 0x0001 | 0x0008;

const _modelRay = new THREE.Raycaster();
_modelRay.layers.enableAll();
const _screenCenter = new THREE.Vector2(0, 0);
const _origin = new THREE.Vector3();
const _direction = new THREE.Vector3();
let shotSequence = Date.now();
const _hitPosition = new THREE.Vector3();
const _muzzleOrigin = new THREE.Vector3();
const _intendedHitPosition = new THREE.Vector3();
const _spreadAxisA = new THREE.Vector3();
const _spreadAxisB = new THREE.Vector3();
const _spreadReference = new THREE.Vector3(0, 1, 0);
const _focusTarget = new THREE.Vector3();
// 과열 갈래: 광선이 끊기지 않고 이어진 시작 시각과 마지막으로 그린 시각
let laserStreakFrom = 0;
let laserDrawnAt = -Infinity;

function isSurfaceCollider(collider: { collisionGroups: () => number }) {
  const membership = (collider.collisionGroups() >>> 16) & 0xffff;
  return (membership & SURFACE_HIT_MEMBERSHIP) !== 0;
}

function applyDirectionSpread(direction: THREE.Vector3, spreadDeg: number) {
  if (spreadDeg <= 0) return;

  _spreadAxisA.crossVectors(direction, _spreadReference);
  if (_spreadAxisA.lengthSq() < 0.000001) _spreadAxisA.set(1, 0, 0).cross(direction);
  _spreadAxisA.normalize();
  _spreadAxisB.crossVectors(direction, _spreadAxisA).normalize();

  const maxAngle = THREE.MathUtils.degToRad(spreadDeg);
  const angle = Math.sqrt(Math.random()) * maxAngle;
  const theta = Math.random() * Math.PI * 2;

  direction
    .multiplyScalar(Math.cos(angle))
    .addScaledVector(_spreadAxisA, Math.cos(theta) * Math.sin(angle))
    .addScaledVector(_spreadAxisB, Math.sin(theta) * Math.sin(angle))
    .normalize();
}

// 다음 발사까지의 간격. 탄창이 없는 근접 무기는 장전 증강이 이 재사용 시간을 줄인다.
export function getFireIntervalMs(
  def: { fireRate: number }, melee: boolean, stats: { fireRateMultiplier: number; reloadMultiplier: number },
) {
  return 1000 / (def.fireRate * stats.fireRateMultiplier) * (melee ? stats.reloadMultiplier : 1);
}

interface ReloadState {
  isReloading: boolean;
  isAiming: boolean;
  reloadStartedAt: number;
}

function startReload(weapon: ReloadState, now: number) {
  weapon.isReloading = true;
  weapon.isAiming = false;
  weapon.reloadStartedAt = now;
}

export function updateHitscanFireSystem(world: World, rapierWorld: RapierWorld, camera: THREE.Camera, screenAim?: ScreenAim) {
  if (!canPerformNetworkActivity()) return;
  const now = performance.now();

  world.query(IsPlayer, WeaponRef, CharacterRef).updateEach(([, weapon, character]) => {
    const weaponId = weapon.currentWeaponId;
    if (!isFirearmWeaponId(weaponId)) return;

    const def = getWeaponDef(weaponId);
    if (!isFirearmWeaponDefinition(def)) return;

    const ammo = weapon.ammoByWeaponId[weaponId];
    const secondary = weaponId === "PISTOL" ? getSecondaryWeaponDef() : null;
    // 레이저는 누르고 있는 동안 발사 간격과 무관하게 매 프레임 광선을 이어 그린다.
    if (secondary?.gauge === "energy" && weapon.triggerHeld && !weapon.switchedWeaponThisFrame && ammo.magazineAmmo >= 1) {
      camera.updateWorldMatrix(true, false);
      _modelRay.setFromCamera(_screenCenter, camera);
      const beamAim = resolveAimRay(world, rapierWorld, _modelRay.ray.origin, _modelRay.ray.direction, secondary.range, character.rigidBody);
      getHeldWeaponMuzzleWorldPosition(character, weapon.isAiming, _muzzleOrigin);
      const snapshot = useProgressionStore.getState().snapshot;
      if (now - laserDrawnAt > PATH_TUNING.laserStreakGapMs) laserStreakFrom = now;
      laserDrawnAt = now;
      const overload = pathRank(snapshot, "MASTER_LASER_OVERLOAD");
      const ramp = Math.min(1, (now - laserStreakFrom) / PATH_TUNING.laserOverloadRampMs);
      // 집중 갈래는 조준점 근처의 적에게 광선이 휘어 붙는다.
      const focused = findLaserFocusTarget(world, _modelRay.ray.origin, _modelRay.ray.direction,
        PATH_TUNING.laserFocusConeDeg(pathRank(snapshot, "MASTER_LASER_FOCUS")), secondary.range, _focusTarget);
      showLiveLaserBeam(_muzzleOrigin, focused ? _focusTarget : beamAim.point, now,
        1 + overload * PATH_TUNING.laserOverloadWidthPerRank * ramp);
    }
    const shouldFire = def.fireMode === "auto" ? weapon.triggerHeld : weapon.triggerPressedThisFrame;

    if (weapon.switchedWeaponThisFrame) return;
    if (!shouldFire || weapon.isReloading || now < weapon.fireCooldownUntil) return;

    // 근접 돌진 무기는 탄약을 쓰지 않고 발사 간격만 따른다.
    const dashDistance = secondary?.dashDistance ?? 0;
    // 과열된 동안에는 식을 때까지 쏘지 못한다.
    if (secondary?.gauge === "heat" && weapon.secondaryOverheated) return;
    // 에너지는 소수로 차오르므로 한 발 분량이 모였는지로 판단한다.
    if (dashDistance === 0 && ammo.magazineAmmo < 1) {
      if (canReloadAmmo(ammo, def, useProgressionStore.getState().snapshot.stats.magazineSizeMultiplier)) {
        startReload(weapon, now);
        return;
      }
      weapon.emptyClickUntil = now + EMPTY_CLICK_MS;
      weapon.fireCooldownUntil = now + 120;
      return;
    }

    const isAiming = weapon.isAiming;
    if (dashDistance === 0) ammo.magazineAmmo -= 1;
    if (secondary) {
      weapon.secondaryFiredAt = now;
      if (secondary.gauge === "heat") {
        weapon.secondaryHeat = Math.min(1, weapon.secondaryHeat + SECONDARY_GAUGE.heatPerShot);
        const overheated = weapon.secondaryHeat >= 1;
        // 광폭 갈래: 과열되는 순간부터 잠시 빨라진다. 주변 피해는 서버가 같은 과열 시점에 낸다.
        const frenzy = pathRank(useProgressionStore.getState().snapshot, "MASTER_GATLING_FRENZY");
        if (overheated && !weapon.secondaryOverheated && frenzy > 0) {
          useProgressionStore.setState({ frenzyUntil: now + PATH_TUNING.frenzyDurationMs(frenzy) });
        }
        weapon.secondaryOverheated = overheated;
      }
    }
    if (!secondary?.beam) void sound.play('weaponFire', { volume: 0.45 });
    weapon.shotSequence += 1;
    const stats = useProgressionStore.getState().snapshot.stats;
    weapon.fireCooldownUntil = now + getFireIntervalMs(def, dashDistance > 0, stats);
    if (dashDistance === 0 && ammo.magazineAmmo < 1 && canReloadAmmo(ammo, def, useProgressionStore.getState().snapshot.stats.magazineSizeMultiplier)) {
      startReload(weapon, now);
    }

    const useScreenPick = isAiming && def.adsSpreadDeg === 0 && screenAim;
    if (useScreenPick) {
      _origin.copy(useScreenPick.origin);
      _direction.copy(useScreenPick.direction);
    } else {
      camera.updateWorldMatrix(true, false);
      _modelRay.setFromCamera(_screenCenter, camera);
      _origin.copy(_modelRay.ray.origin);
      _direction.copy(_modelRay.ray.direction);
      applyDirectionSpread(_direction, isAiming ? def.adsSpreadDeg : def.hipSpreadDeg);
    }
    getHeldWeaponMuzzleWorldPosition(character, isAiming, _muzzleOrigin);

    const payload = {
      shotId: String(++shotSequence),
      weaponId,
      origin: { x: _origin.x, y: _origin.y, z: _origin.z },
      muzzleOrigin: { x: _muzzleOrigin.x, y: _muzzleOrigin.y, z: _muzzleOrigin.z },
      direction: { x: _direction.x, y: _direction.y, z: _direction.z },
      firedAt: Date.now(),
      ...(weaponId === "PISTOL" && getSecondaryWeaponId() !== "PISTOL" ? { secondary: getSecondaryWeaponId() } : {}),
    };

    if (dashDistance > 0) {
      // 피해는 서버가 돌진 경로를 따라 판정한다. 여기서는 몸만 내보내고 발사 사실을 알린다.
      // 돌진 거리는 무기 전용 강화로 늘어나므로 서버가 내려준 값을 쓴다.
      startMovementBurst(_direction, stats.dashDistance || dashDistance, KATANA_DASH_MS);
      useNetworkStore.getState().syncWeaponFire?.(payload);
      return;
    }

    const recoil = getWeaponRecoilSettings(weaponId);
    const recoilMultiplier = (isAiming ? def.adsRecoilMultiplier : 1) * stats.recoilMultiplier;
    addCameraRecoil(
      recoil.recoilPitch * recoilMultiplier,
      recoil.recoilYaw * recoilMultiplier,
      recoil.recoilRecovery,
    );

    // ADS consumes exactly the screen pick used to highlight the crosshair.
    const aim = useScreenPick || resolveAimRay(world, rapierWorld, _origin, _direction, def.range, character.rigidBody);
    const cameraHit = aim.cameraHit;
    const visibleEnemyId = aim.enemyId;
    _intendedHitPosition.copy(aim.point);

    // The crosshair camera ray is the single gameplay ray, as with remote fire.
    // The muzzle is presentation-only: a second ray here can point backwards at
    // close range and replace a visible enemy hit with a surface beside the player.
    // 집중 갈래는 서버가 직접 대상을 고르므로 명중 후보를 보내지 않는다.
    const focusCone = weaponId === "PISTOL"
      ? PATH_TUNING.laserFocusConeDeg(pathRank(useProgressionStore.getState().snapshot, "MASTER_LASER_FOCUS")) : 0;
    if (focusCone > 0 && findLaserFocusTarget(world, _origin, _direction, focusCone, def.range, _focusTarget)) {
      _intendedHitPosition.copy(_focusTarget);
    }
    const visualPayload = { ...payload, tracerTarget: {
      x: _intendedHitPosition.x, y: _intendedHitPosition.y, z: _intendedHitPosition.z,
    } };
    useWeaponFxStore.getState().addFire(visualPayload, false);
    useNetworkStore.getState().syncWeaponFire?.(visualPayload);
    if (focusCone > 0) return;
    if (!cameraHit && !aim.obstacleHit && !visibleEnemyId) return;

    _hitPosition.copy(_intendedHitPosition);
    const colliderHandle = visibleEnemyId ? null : cameraHit?.collider.handle;
    let targetId: string | null = null;
    const enemyId: string | null = visibleEnemyId;
    const hitPeerId = !enemyId && cameraHit
      ? (cameraHit.collider.parent()?.userData as { peerId?: unknown } | undefined)?.peerId
      : null;
    const playerId = typeof hitPeerId === 'string' && hitPeerId !== useNetworkStore.getState().playerId
      ? hitPeerId : null;

    if (!playerId) world.query(TargetDummyRef).updateEach(([target]) => {
      if (target.colliderHandle === colliderHandle) targetId = target.id;
    });


    if (!targetId && !enemyId && !playerId) {
      const surface = aim.obstacleHit ?? (cameraHit && isSurfaceCollider(cameraHit.collider) ? cameraHit : null);
      if (!surface) return;
      const normal = { x: surface.normal.x, y: surface.normal.y, z: surface.normal.z };
      const position = { x: _hitPosition.x, y: _hitPosition.y, z: _hitPosition.z };
      useWeaponFxStore.getState().addImpact(position, { normal, weaponId, kind: "surface" });
      useWeaponFxStore.getState().addDecal(position, { normal, weaponId });
      void sound.play("weaponImpactSurface", { volume: 0.35 });
      return;
    }

    const targetKind = enemyId ? "enemy" : playerId ? "player" : "targetDummy";
    const targetCandidate: HitscanTargetCandidate = {
      shotId: payload.shotId,
      targetKind,
      targetId: enemyId ?? playerId ?? targetId,
      hitPosition: _hitPosition.clone(),
      hitDirection: _direction.clone(),
      weaponId,
    };
    if (targetKind === "enemy" || targetKind === "player") pendingHits.add(payload.shotId, targetCandidate, performance.now());
    useNetworkStore.getState().syncHitscanTargetCandidate?.(
      { ...toHitscanTargetCandidatePayload(targetCandidate),
        knockbackMultiplier: getHitFeelSettings(weaponId).knockbackMultiplier },
    );
    world.spawn(HitscanHit({
      shotId: payload.shotId,
      ownerEntity: null,
      targetKind: targetCandidate.targetKind,
      targetId: targetCandidate.targetId,
      hitPosition: targetCandidate.hitPosition,
      hitDirection: targetCandidate.hitDirection,
      weaponId: targetCandidate.weaponId,
      ownerProcessed: false,
      targetProcessed: false,
    }));
  });
}
