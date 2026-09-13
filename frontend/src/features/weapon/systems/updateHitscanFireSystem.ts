import { pendingHits } from "@/features/weapon/pendingHits";
import type { World } from "koota";
import * as THREE from "three";
import { Ray, type World as RapierWorld } from "@dimforge/rapier3d-compat";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { EnemyRef } from "@/core/traits/EnemyRef";
import {
  HitscanHit,
  toHitscanTargetCandidatePayload,
  type HitscanTargetCandidate,
} from "@/core/events/HitscanHit";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { TargetDummyRef } from "@/core/traits/TargetDummyRef";
import { WeaponRef } from "@/core/traits/WeaponRef";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { useWeaponFxStore } from "@/features/weapon/stores/useWeaponFxStore";
import { getHeldWeaponMuzzleWorldPosition } from "@/features/weapon/weaponMuzzle";
import { getWeaponRecoilSettings, isFirearmWeaponDefinition, isFirearmWeaponId, WEAPON_DEFS } from "@/features/weapon/weaponDefs";
import { canReloadAmmo } from "@/features/weapon/weaponAmmo";
import { addCameraRecoil } from "@/features/camera/cameraInputBuffer";
import { sound } from "@/features/audio/sound";

// Ray hits GROUND(0x0001), OBSTACLE(0x0008), REMOTE_PLAYER(0x0080), TARGET_DUMMY(0x0100), ENEMY(0x0400).
const HITSCAN_RAY_GROUPS = (0x8000 << 16) | 0x0589;
const EMPTY_CLICK_MS = 260;
const SURFACE_HIT_MEMBERSHIP = 0x0001 | 0x0008;

const _origin = new THREE.Vector3();
const _direction = new THREE.Vector3();
let shotSequence = Date.now();
const _hitPosition = new THREE.Vector3();
const _muzzleOrigin = new THREE.Vector3();
const _intendedHitPosition = new THREE.Vector3();
const _muzzleDirection = new THREE.Vector3();
const _spreadAxisA = new THREE.Vector3();
const _spreadAxisB = new THREE.Vector3();
const _spreadReference = new THREE.Vector3(0, 1, 0);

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

export function updateHitscanFireSystem(world: World, rapierWorld: RapierWorld, camera: THREE.Camera) {
  const now = performance.now();

  world.query(IsPlayer, WeaponRef, CharacterRef).updateEach(([, weapon, character]) => {
    const weaponId = weapon.currentWeaponId;
    if (!isFirearmWeaponId(weaponId)) return;

    const def = WEAPON_DEFS[weaponId];
    if (!isFirearmWeaponDefinition(def)) return;

    const ammo = weapon.ammoByWeaponId[weaponId];
    const shouldFire = def.fireMode === "auto" ? weapon.triggerHeld : weapon.triggerPressedThisFrame;

    if (weapon.switchedWeaponThisFrame) return;
    if (!shouldFire || weapon.isReloading || now < weapon.fireCooldownUntil) return;

    if (ammo.magazineAmmo <= 0) {
      if (canReloadAmmo(ammo, def)) {
        startReload(weapon, now);
        return;
      }
      weapon.emptyClickUntil = now + EMPTY_CLICK_MS;
      weapon.fireCooldownUntil = now + 120;
      return;
    }

    ammo.magazineAmmo -= 1;
    weapon.shotSequence += 1;
    weapon.fireCooldownUntil = now + 1000 / def.fireRate;
    if (ammo.magazineAmmo <= 0 && canReloadAmmo(ammo, def)) {
      startReload(weapon, now);
    }

    camera.getWorldPosition(_origin);
    camera.getWorldDirection(_direction).normalize();
    applyDirectionSpread(_direction, weapon.isAiming ? def.adsSpreadDeg : def.hipSpreadDeg);
    getHeldWeaponMuzzleWorldPosition(character, weapon.isAiming, _muzzleOrigin);

    const payload = {
      shotId: String(++shotSequence),
      weaponId,
      origin: { x: _origin.x, y: _origin.y, z: _origin.z },
      muzzleOrigin: { x: _muzzleOrigin.x, y: _muzzleOrigin.y, z: _muzzleOrigin.z },
      direction: { x: _direction.x, y: _direction.y, z: _direction.z },
      firedAt: Date.now(),
    };
    useWeaponFxStore.getState().addFire(payload, false);
    useNetworkStore.getState().syncWeaponFire?.(payload);
    const recoil = getWeaponRecoilSettings(weaponId);
    const recoilMultiplier = weapon.isAiming ? def.adsRecoilMultiplier : 1;
    addCameraRecoil(
      recoil.recoilPitch * recoilMultiplier,
      recoil.recoilYaw * recoilMultiplier,
      recoil.recoilRecovery,
    );

    const cameraHit = rapierWorld.castRayAndGetNormal(
      new Ray(_origin, _direction),
      def.range,
      true,
      undefined,
      HITSCAN_RAY_GROUPS,
      undefined,
      character.rigidBody,
    );

    if (cameraHit) {
      _intendedHitPosition.copy(_origin).addScaledVector(_direction, cameraHit.timeOfImpact);
    } else {
      _intendedHitPosition.copy(_origin).addScaledVector(_direction, def.range);
    }

    _muzzleDirection.subVectors(_intendedHitPosition, _muzzleOrigin);
    const muzzleRayDistance = _muzzleDirection.length();
    if (muzzleRayDistance > 0.000001) {
      _muzzleDirection.multiplyScalar(1 / muzzleRayDistance);
      const muzzleHit = rapierWorld.castRayAndGetNormal(
        new Ray(_muzzleOrigin, _muzzleDirection),
        muzzleRayDistance,
        true,
        undefined,
        HITSCAN_RAY_GROUPS,
        undefined,
        character.rigidBody,
      );

      if (muzzleHit && isSurfaceCollider(muzzleHit.collider)) {
        _hitPosition.copy(_muzzleOrigin).addScaledVector(_muzzleDirection, muzzleHit.timeOfImpact);
        const normal = { x: muzzleHit.normal.x, y: muzzleHit.normal.y, z: muzzleHit.normal.z };
        const position = { x: _hitPosition.x, y: _hitPosition.y, z: _hitPosition.z };
        useWeaponFxStore.getState().addImpact(position, { normal, weaponId, kind: "surface" });
        useWeaponFxStore.getState().addDecal(position, { normal, weaponId });
        void sound.play("weaponImpactSurface", { volume: 0.35 });
        return;
      }
    }

    if (!cameraHit) return;

    _hitPosition.copy(_intendedHitPosition);
    const colliderHandle = cameraHit.collider.handle;
    let targetId: string | null = null;
    let enemyId: string | null = null;

    world.query(TargetDummyRef).updateEach(([target]) => {
      if (target.colliderHandle === colliderHandle) targetId = target.id;
    });
    world.query(EnemyRef).updateEach(([enemy]) => {
      if (enemy.colliderHandle === colliderHandle) enemyId = enemy.id;
    });

    if (!targetId && !enemyId) {
      if (!isSurfaceCollider(cameraHit.collider)) return;
      const normal = { x: cameraHit.normal.x, y: cameraHit.normal.y, z: cameraHit.normal.z };
      const position = { x: _hitPosition.x, y: _hitPosition.y, z: _hitPosition.z };
      useWeaponFxStore.getState().addImpact(position, { normal, weaponId, kind: "surface" });
      useWeaponFxStore.getState().addDecal(position, { normal, weaponId });
      void sound.play("weaponImpactSurface", { volume: 0.35 });
      return;
    }

    const targetKind = enemyId ? "enemy" : "targetDummy";
    const targetCandidate: HitscanTargetCandidate = {
      shotId: payload.shotId,
      targetKind,
      targetId: enemyId ?? targetId,
      hitPosition: _hitPosition.clone(),
      hitDirection: _direction.clone(),
      weaponId,
    };
    if (targetKind === "enemy") pendingHits.add(payload.shotId, targetCandidate, performance.now());
    useNetworkStore.getState().syncHitscanTargetCandidate?.(
      toHitscanTargetCandidatePayload(targetCandidate),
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
