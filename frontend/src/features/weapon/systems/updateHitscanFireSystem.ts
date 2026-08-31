import type { World } from "koota";
import * as THREE from "three";
import { Ray, type World as RapierWorld } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { HitscanHit } from "@/core/events/HitscanHit";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { TargetDummyRef } from "@/core/traits/TargetDummyRef";
import { WeaponRef } from "@/core/traits/WeaponRef";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { useWeaponFxStore } from "@/features/weapon/stores/useWeaponFxStore";
import { getHeldWeaponMuzzleWorldPosition } from "@/features/weapon/weaponMuzzle";
import { getWeaponRecoilSettings, isFirearmWeaponDefinition, isFirearmWeaponId, WEAPON_DEFS } from "@/features/weapon/weaponDefs";
import { addCameraRecoil } from "@/features/camera/cameraInputBuffer";

// Ray hits GROUND(0x0001), OBSTACLE(0x0008), REMOTE_PLAYER(0x0080), TARGET_DUMMY(0x0100).
const HITSCAN_RAY_GROUPS = (0x8000 << 16) | 0x0189;
const EMPTY_CLICK_MS = 260;
const SURFACE_HIT_MEMBERSHIP = 0x0001 | 0x0008;

const _origin = new THREE.Vector3();
const _direction = new THREE.Vector3();
const _hitPosition = new THREE.Vector3();
const _muzzleOrigin = new THREE.Vector3();

export function updateHitscanFireSystem(world: World, rapierWorld: RapierWorld, camera: THREE.Camera) {
  const now = performance.now();

  world.query(IsPlayer, WeaponRef, CharacterRef).updateEach(([, weapon, character]) => {
    const weaponId = weapon.currentWeaponId;
    if (!isFirearmWeaponId(weaponId)) return;

    const def = WEAPON_DEFS[weaponId];
    if (!isFirearmWeaponDefinition(def)) return;

    const ammo = weapon.ammoByWeaponId[weaponId];
    const shouldFire = def.fireMode === "auto" ? weapon.triggerHeld : weapon.triggerPressedThisFrame;

    if (!shouldFire || weapon.isReloading || now < weapon.fireCooldownUntil) return;

    if (ammo.magazineAmmo <= 0) {
      weapon.emptyClickUntil = now + EMPTY_CLICK_MS;
      weapon.fireCooldownUntil = now + 120;
      return;
    }

    ammo.magazineAmmo -= 1;
    weapon.shotSequence += 1;
    weapon.fireCooldownUntil = now + 1000 / def.fireRate;

    camera.getWorldPosition(_origin);
    camera.getWorldDirection(_direction).normalize();
    getHeldWeaponMuzzleWorldPosition(character, camera, weapon.isAiming, _muzzleOrigin);

    const playerId = useNetworkStore.getState().playerId || "local";
    const payload = {
      shotId: `${playerId}:${weapon.shotSequence}`,
      weaponId,
      origin: { x: _origin.x, y: _origin.y, z: _origin.z },
      muzzleOrigin: { x: _muzzleOrigin.x, y: _muzzleOrigin.y, z: _muzzleOrigin.z },
      direction: { x: _direction.x, y: _direction.y, z: _direction.z },
      firedAt: Date.now(),
    };
    useWeaponFxStore.getState().addFire(payload, false);
    useNetworkStore.getState().syncWeaponFire?.(payload);
    const recoil = getWeaponRecoilSettings(weaponId);
    addCameraRecoil(recoil.recoilPitch, recoil.recoilYaw, recoil.recoilRecovery);

    const hit = rapierWorld.castRay(
      new Ray(_origin, _direction),
      def.range,
      true,
      undefined,
      HITSCAN_RAY_GROUPS,
      undefined,
      character.rigidBody,
    );

    if (!hit) return;

    _hitPosition.copy(_origin).addScaledVector(_direction, hit.timeOfImpact);
    const colliderHandle = hit.collider.handle;
    let targetId: string | null = null;

    world.query(TargetDummyRef).updateEach(([target]) => {
      if (target.colliderHandle === colliderHandle) targetId = target.id;
    });

    const membership = (hit.collider.collisionGroups() >>> 16) & 0xffff;
    const isSurfaceHit = (membership & SURFACE_HIT_MEMBERSHIP) !== 0;

    if (!targetId) {
      if (!isSurfaceHit) return;
      useWeaponFxStore.getState().addImpact({ x: _hitPosition.x, y: _hitPosition.y, z: _hitPosition.z });
      return;
    }

    world.spawn(HitscanHit({
      ownerEntity: null,
      targetKind: "targetDummy",
      targetId,
      hitPosition: _hitPosition.clone(),
      weaponId,
      ownerProcessed: false,
      targetProcessed: false,
    }));
  });
}
