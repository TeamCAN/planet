import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { Character } from '../core/traits/CharacterRef';
import { playerSettings } from '../features/player/constants';
import { AUTUMN_ROCK_PRESETS } from '../features/planet/objects/rock/config/rockPresets';
import { createProceduralRockGeometry } from '../features/planet/objects/rock/geometry/proceduralRock';
import { getRockColliderHull } from '../features/planet/objects/rendering/rockColliderHull';
import { COLLISION_GROUPS } from '../global/constants';

await RAPIER.init();
const preset = AUTUMN_ROCK_PRESETS.find(value => value.geometry.shape === 'slab')!;
const geometry = createProceduralRockGeometry(preset.geometry);
const hull = getRockColliderHull(geometry);
let frames = 0;
let jumps = 0;
try {
  for (const up of [new Vector3(1, 0, 0), new Vector3(.3, -.7, .2).normalize()]) {
    const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up);
    const inverse = rotation.clone().invert();
    const local = (x: number, y: number, z: number) => new Vector3(x, y, z).applyQuaternion(rotation);
    for (const scale of [.5, 1, 1.4]) for (const z of [-1, 0, 1]) for (const jumpX of [-6, -4]) {
      const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
      let character: Character | null = null;
      try {
        const floorPosition = local(0, 498, 0), rockPosition = local(0, 499, 0), start = local(-12, 500.02, z);
        world.createCollider(RAPIER.ColliderDesc.cuboid(40, 1, 40)
          .setTranslation(floorPosition.x, floorPosition.y, floorPosition.z).setRotation(rotation).setCollisionGroups(COLLISION_GROUPS.GROUND));
        const rock = world.createCollider(RAPIER.ColliderDesc.convexMesh(Float32Array.from(hull.vertices, value => value * scale), hull.indices)!
          .setTranslation(rockPosition.x, rockPosition.y, rockPosition.z).setRotation(rotation).setCollisionGroups(COLLISION_GROUPS.OBSTACLE));
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(start.x, start.y, start.z).setRotation(rotation));
        const { halfHeight, radius } = playerSettings.standingCollider;
        const collider = world.createCollider(RAPIER.ColliderDesc.capsule(halfHeight, radius).setCollisionGroups(COLLISION_GROUPS.PLAYER), body);
        world.step();
        character = new Character(world, collider, body);
        let attemptedJump = false;
        for (let frame = 0; frame < 180; frame++) {
          if (!attemptedJump && new Vector3().copy(body.translation()).applyQuaternion(inverse).x >= jumpX) {
            character.tryJump(true, playerSettings.jumpVelocity);
            if (character.verticalVelocity > 0) jumps++;
            attemptedJump = true;
          }
          character.move(local(.1, 0, 0), 1 / 60, rotation);
          world.step(); frames++;
          const context = `scale=${scale}, z=${z}, jumpX=${jumpX}, frame=${frame}, up=${up.toArray()}`;
          assert.equal(collider.shape.intersectsShape(collider.translation(), collider.rotation(), rock.shape, rock.translation(), rock.rotation()), false,
            `capsule must not penetrate the slab: ${context}`);
          if (character.characterController.computedGrounded()) {
            assert.ok(character.verticalVelocity >= -.1, `supported capsule must not accumulate falling speed: ${context}`);
          }
        }
      } finally { character?.dispose(); world.free(); }
    }
  }
  assert.ok(jumps > 0, 'the scenarios must include real jumps as well as blocked edge approaches');
  console.log(`Autumn slab side approach, jump and landing: ${frames} frames, ${jumps} jumps, no penetration or supported fall-speed buildup`);
} finally { geometry.dispose(); }
