import assert from 'node:assert/strict';
import { createWorld } from 'koota';
import { BoxGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3 } from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { CharacterRef, type Character } from '../core/traits/CharacterRef';
import { IsPlayer } from '../core/traits/IsPlayer';
import { WeaponRef } from '../core/traits/WeaponRef';
import { EnemyRef } from '../core/traits/EnemyRef';
import { ThreeRef } from '../core/traits/ThreeRef';
import { HitscanHit } from '../core/events/HitscanHit';
import { TargetDummyRef } from '../core/traits/TargetDummyRef';
import { consumeCameraRecoil, consumeCameraShake, consumeFovPunch, resetCameraInput } from '../features/camera/cameraInputBuffer';
import { initialProgression, useProgressionStore } from '../features/progression/useProgressionStore';
import { pendingHitscanResults } from '../features/network/networkEventQueue';
import { pendingHits } from '../features/weapon/pendingHits';
import { processHitscanFeedback } from '../features/weapon/systems/processHitscanFeedback';
import { updateHitscanFireSystem } from '../features/weapon/systems/updateHitscanFireSystem';
import { getWeaponDef, isFirearmWeaponDefinition, setSecondaryWeaponId, type SecondaryWeaponId } from '../features/weapon/weaponDefs';
import { useWeaponFxStore } from '../features/weapon/stores/useWeaponFxStore';

await RAPIER.init();
const geometry = new BoxGeometry(4, 4, 4);
const material = new MeshBasicMaterial();
const originalRandom = Math.random;
// Match the random recoil/spread samples between hit and miss runs.
Math.random = () => 0.5;

function shoot(secondary: SecondaryWeaponId | null, isAiming: boolean, multiplier: number, hit: boolean) {
  const world = createWorld();
  const physics = new RAPIER.World({ x: 0, y: 0, z: 0 });
  resetCameraInput();
  pendingHits.clear();
  pendingHitscanResults.length = 0;
  useWeaponFxStore.getState().clear();
  setSecondaryWeaponId(secondary ?? 'PISTOL');
  const snapshot = initialProgression();
  snapshot.stats.recoilMultiplier = multiplier;
  useProgressionStore.setState({ snapshot });
  const weaponId = secondary ? 'PISTOL' : 'RIFLE';
  const def = getWeaponDef(weaponId);
  assert.ok(isFirearmWeaponDefinition(def));
  const body = physics.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  world.spawn(IsPlayer(), WeaponRef(), CharacterRef({
    rigidBody: body, visualPosition: new Vector3(), up: new Vector3(0, 1, 0),
    aimForward: new Vector3(0, 0, -1), planarForward: new Vector3(0, 0, -1), isProne: false,
  } as unknown as Character));
  world.query(WeaponRef).updateEach(([weapon]) => {
    weapon.currentWeaponId = weaponId;
    weapon.isAiming = isAiming;
    weapon.triggerHeld = true;
    weapon.triggerPressedThisFrame = true;
  });
  if (hit) {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(0, 0, -10);
    const enemy = world.spawn(EnemyRef(), ThreeRef(mesh));
    enemy.set(EnemyRef, { ...enemy.get(EnemyRef)!, id: 'enemy' });
  }
  try {
    updateHitscanFireSystem(world, physics, new PerspectiveCamera(50, 1, 0.1, 2000));
    assert.equal(pendingHits.size, hit ? 1 : 0, 'exercise actual enemy picking');
    processHitscanFeedback(world); // Predicted impact.
    if (hit) {
      const fire = useWeaponFxStore.getState().fires[0];
      pendingHitscanResults.push({ shotId: fire.shotId, targetId: 'enemy', weaponId,
        accepted: true, damage: 25, hp: 75, killed: false });
      processHitscanFeedback(world); // Authoritative confirmation.
      assert.ok(useWeaponFxStore.getState().lastHitMarkerAt > 0, 'preserve hit marker');
      assert.ok(useWeaponFxStore.getState().impacts.length > 0, 'preserve impact effects');
    }
    const pitches: number[] = [];
    for (let frame = 0; frame < 20; frame++) {
      const recoil = consumeCameraRecoil(1 / 60);
      const shake = consumeCameraShake();
      assert.deepEqual(shake, { x: 0, y: 0 }, 'hits must not add aim rotation on either axis');
      assert.equal(consumeFovPunch(1 / 60), 0, 'hits must not change zoom');
      pitches.push(recoil.pitch);
    }
    assert.ok(Math.abs(pitches[0] - def.recoilPitch * (isAiming ? def.adsRecoilMultiplier : 1) * multiplier * 1.01) < 1e-12);
    return pitches;
  } finally {
    world.destroy();
    physics.free();
  }
}

try {
  for (const secondary of [null, 'PISTOL', 'LASER', 'GATLING', 'RPG', 'SNIPER'] as const) {
    for (const aiming of [false, true]) {
      for (const multiplier of [1, 0.4, 0]) {
        assert.deepEqual(shoot(secondary, aiming, multiplier, true), shoot(secondary, aiming, multiplier, false),
          `${secondary ?? 'RIFLE'}: hit and miss recoil must match (ADS=${aiming}, multiplier=${multiplier})`);
      }
    }
  }

  // Dummy reactions use the immediate feedback path, without server confirmation.
  const world = createWorld();
  try {
    for (const weaponId of ['RIFLE', 'PISTOL'] as const) {
      resetCameraInput();
      const dummy = world.spawn(TargetDummyRef());
      dummy.set(TargetDummyRef, { ...dummy.get(TargetDummyRef)!, id: 'dummy' });
      const hit = world.spawn(HitscanHit());
      hit.set(HitscanHit, { ...hit.get(HitscanHit)!, targetKind: 'targetDummy', targetId: 'dummy', weaponId });
      processHitscanFeedback(world);
      assert.ok(dummy.get(TargetDummyRef)!.hitReactUntil > 0);
      assert.deepEqual(consumeCameraShake(), { x: 0, y: 0 });
      assert.equal(consumeFovPunch(1 / 60), 0);
      dummy.destroy();
    }
  } finally {
    world.destroy();
  }
} finally {
  Math.random = originalRandom;
  geometry.dispose();
  material.dispose();
  resetCameraInput();
  pendingHits.clear();
  pendingHitscanResults.length = 0;
  useWeaponFxStore.getState().clear();
  useProgressionStore.getState().reset();
  setSecondaryWeaponId('PISTOL');
}
console.log('Hit/miss recoil parity, ADS, recoil reductions, all firearms and dummy feedback passed.');
