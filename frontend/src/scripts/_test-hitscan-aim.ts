import assert from 'node:assert/strict';
import { createWorld } from 'koota';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { CharacterRef, type Character } from '../core/traits/CharacterRef';
import { IsPlayer } from '../core/traits/IsPlayer';
import { WeaponRef } from '../core/traits/WeaponRef';
import { EnemyRef } from '../core/traits/EnemyRef';
import { ThreeRef } from '../core/traits/ThreeRef';
import { updateHitscanFireSystem } from '../features/weapon/systems/updateHitscanFireSystem';
import { useNetworkStore } from '../features/network/stores/useNetworkStore';
import { useWeaponFxStore } from '../features/weapon/stores/useWeaponFxStore';
import type { WeaponHitscanCandidatePayload } from '../features/network/types';

await RAPIER.init();
const geometry = new THREE.BoxGeometry(1.4, 1.4, 1.4);
const material = new THREE.MeshBasicMaterial();

function shoot(distance: number, obstruction: 'none' | 'muzzle' | 'camera', lastRound = false,
  weaponId: 'RIFLE' | 'PISTOL' = 'RIFLE', tilt = 0, targetKind: 'enemy' | 'player' = 'enemy') {
  const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tilt);
  const world = createWorld();
  const physics = new RAPIER.World({ x: 0, y: 0, z: 0 });
  const body = physics.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  const player = world.spawn(IsPlayer(), WeaponRef(),
    CharacterRef({ rigidBody: body, visualPosition: new THREE.Vector3(),
      up: new THREE.Vector3(0, 1, 0).applyQuaternion(rotation), aimForward: new THREE.Vector3(0, 0, -1).applyQuaternion(rotation),
      planarForward: new THREE.Vector3(0, 0, -1), isProne: false } as unknown as Character));
  world.query(WeaponRef).updateEach(([weapon]) => { weapon.currentWeaponId = weaponId; weapon.isAiming = true; weapon.triggerHeld = true; weapon.triggerPressedThisFrame = true; });
  if (lastRound) world.query(WeaponRef).updateEach(([weapon]) => { weapon.ammoByWeaponId[weaponId].magazineAmmo = 1; });
  const model = new THREE.Mesh(geometry, material);
  model.position.set(0, 1, 3.1 - distance).applyQuaternion(rotation);
  model.quaternion.copy(rotation);
  // Intentionally stale matrices: the shot must use the final animated transform.
  model.updateMatrixWorld();
  model.scale.set(1.15, 0.9, 1.15);
  if (targetKind === 'enemy') {
    world.spawn(EnemyRef(), ThreeRef(model));
    world.query(EnemyRef).updateEach(([enemy]) => { enemy.id = 'near-target'; });
  } else {
    const remote = physics.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(model.position.x, model.position.y, model.position.z));
    remote.userData = { peerId: 'remote-player' };
    physics.createCollider(RAPIER.ColliderDesc.capsule(0.7, 0.5)
      .setCollisionGroups((0x0080 << 16) | 0xffff), remote);
  }
  if (obstruction !== 'none') {
    const at = (obstruction === 'muzzle' ? new THREE.Vector3(0.34, 1.24, -0.96) : new THREE.Vector3(0, 1, 2)).applyQuaternion(rotation);
    physics.createCollider(RAPIER.ColliderDesc.cuboid(0.15, 0.15, 0.15)
      .setTranslation(at.x, at.y, at.z).setRotation(rotation).setCollisionGroups((0x0008 << 16) | 0xffff));
  }
  physics.step();
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
  camera.position.set(0, 1, 3.1).applyQuaternion(rotation);
  camera.up.applyQuaternion(rotation);
  camera.lookAt(new THREE.Vector3(0, 1, 0).applyQuaternion(rotation));
  const candidates: WeaponHitscanCandidatePayload[] = [];
  useNetworkStore.setState({ syncWeaponFire: () => {}, syncHitscanTargetCandidate: value => { candidates.push(value); } });
  useWeaponFxStore.getState().clear();
  updateHitscanFireSystem(world, physics, camera);
  const fire = useWeaponFxStore.getState().fires[0];
  assert.ok(fire?.tracerTarget);
  const projected = new THREE.Vector3().copy(fire.tracerTarget).project(camera);
  assert.ok(Math.hypot(projected.x, projected.y) < 1e-6, `impact must project to crosshair: ${projected.toArray()}`);
  assert.equal(candidates.length, obstruction === 'camera' ? 0 : 1);
  if (candidates[0]) assert.deepEqual(candidates[0].hitPosition, fire.tracerTarget);
  if (candidates[0] && targetKind === 'player') {
    assert.equal(candidates[0].targetKind, 'player');
    assert.equal(candidates[0].targetId, 'remote-player');
  }
  player.destroy();
  world.destroy(); physics.free();
}

// Near targets can lie behind the decorative muzzle. The muzzle must not replace
// the camera hit with an unrelated surface behind/beside the target.
shoot(3.1, 'muzzle');
for (const distance of [0.81, 0.82, 0.9, 1, 2, 3.1, 5, 30, 100]) shoot(distance, 'none');
shoot(5, 'camera'); // A wall on the actual aim ray must still block damage.
shoot(5, 'none', false, 'RIFLE', 0, 'player');
shoot(5, 'camera', false, 'RIFLE', 0, 'player');
shoot(2, 'none', true); // Auto reload must preserve the last ADS round's direction.
for (const tilt of [0, Math.PI / 3, Math.PI / 2, Math.PI]) {
  shoot(2, 'muzzle', false, 'PISTOL', tilt);
  shoot(5, 'camera', false, 'PISTOL', tilt);
}
geometry.dispose(); material.dispose();
useNetworkStore.setState({ syncWeaponFire: null, syncHitscanTargetCandidate: null });
console.log('Near/far ADS, camera occlusion, animated models, tracer endpoints and last-round aim passed.');
