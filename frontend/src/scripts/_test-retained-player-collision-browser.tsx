/* eslint-disable react-refresh/only-export-components -- R3F fixture and browser runner share this module. */
import { useLayoutEffect } from 'react';
import { createRoot, extend } from '@react-three/fiber';
import { Physics, useRapier } from '@react-three/rapier';
import { WorldProvider } from 'koota/react';
import { createWorld } from 'koota';
import * as THREE from 'three/webgpu';
import { ColliderDesc, type World, type RigidBody } from '@dimforge/rapier3d-compat';
import PlayerRenderer from '../features/player/PlayerRenderer';
import { CharacterRef } from '../core/traits/CharacterRef';
import { IsPlayer } from '../core/traits/IsPlayer';
import { useLoadingStore } from '../features/ui/stores/useLoadingStore';
import { usePlayerDeathStore } from '../features/player/death/stores/usePlayerDeathStore';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import { COLLISION_GROUPS } from '../global/constants';

const wait = (ms = 50) => new Promise<void>(resolve => setTimeout(resolve, ms));
async function until(condition: () => boolean, label: string) {
  const start = performance.now();
  while (!condition()) {
    if (performance.now() - start > 10000) throw new Error(`Timed out: ${label}`);
    await wait();
  }
}
function Probe({ ready }: { ready: (world: World) => void }) {
  const { world } = useRapier();
  useLayoutEffect(() => ready(world), [world, ready]);
  return null;
}

export async function testRetainedPlayerCollision(forceWebGL: boolean) {
  extend({ Object3D: THREE.Object3D, Group: THREE.Group, Mesh: THREE.Mesh, Points: THREE.Points, PointLight: THREE.PointLight,
    BoxGeometry: THREE.BoxGeometry, ExtrudeGeometry: THREE.ExtrudeGeometry, SphereGeometry: THREE.SphereGeometry, OctahedronGeometry: THREE.OctahedronGeometry,
    MeshBasicMaterial: THREE.MeshBasicMaterial, MeshStandardMaterial: THREE.MeshStandardMaterial });
  const ecs = createWorld();
  const canvas = document.createElement('canvas'); document.body.append(canvas);
  const renderer = new THREE.WebGPURenderer({ canvas, forceWebGL }); await renderer.init();
  const root = createRoot(canvas);
  await root.configure({ gl: renderer, frameloop: 'never', size: { width: 16, height: 16, top: 0, left: 0 } });
  let physics: World | null = null;
  const ready = (world: World) => { physics = world; };
  const render = (sequence: number, pending = false) => root.render(
    <WorldProvider world={ecs}><Physics gravity={[0, 0, 0]}>
      <Probe ready={ready} />
      <PlayerRenderer position={[0, 520, 0]} spawnSequence={sequence} spawnPending={pending} />
    </Physics></WorldProvider>,
  );
  const assert = (condition: unknown, label: string) => { if (!condition) throw new Error(label); };
  const samples: { sequence: number; landingY: number }[] = [];
  let retainedBody: RigidBody | null = null;
  useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
  usePlayerDeathStore.getState().markAlive();
  useLoadingStore.getState().beginPlayerSpawn();
  try {
    render(0);
    await until(() => physics !== null && ecs.query(IsPlayer, CharacterRef).length === 1, 'initial player');
    const world = physics!;
    world.createCollider(ColliderDesc.cuboid(2, 2, 2).setTranslation(0, 515, 0).setCollisionGroups(COLLISION_GROUPS.OBSTACLE));
    for (let sequence = 0; sequence < 4; sequence++) {
      if (sequence) {
        usePlayerDeathStore.getState().triggerDeath('environment');
        await until(() => !retainedBody!.collider(0).isEnabled(), 'death disables capsule');
        render(sequence, true);
        await until(() => ecs.query(IsPlayer, CharacterRef).length === 0 && !retainedBody!.isEnabled(), 'pending spawn releases controller');
        useLoadingStore.getState().beginPlayerSpawn();
        usePlayerDeathStore.getState().markAlive();
        render(sequence);
        await until(() => ecs.query(IsPlayer, CharacterRef).length === 1, 'respawn recreates controller');
      }
      world.step();
      assert(world.characterControllers.size === 1, 'exactly one character controller per life');
      ecs.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
        if (retainedBody) assert(character.rigidBody === retainedBody, 'respawn must retain the rigid body');
        retainedBody = character.rigidBody;
        assert(character.collider.isEnabled() && !character.collider.isSensor(), 'movement uses an enabled solid capsule');
        character.move(new THREE.Vector3(0, -10, 0), 1 / 60);
        const landingY = character.targetTranslation!.y;
        assert(landingY >= 518 && landingY < 520, 'solid rock must stop downward character movement after every respawn');
        samples.push({ sequence, landingY });
      });
    }
    return { forceWebGL, actualGameplay: false, fixture: 'retained PlayerRenderer with fixed rock proxy', samples };
  } finally {
    root.unmount(); await wait(600);
    renderer.dispose(); canvas.remove(); ecs.destroy();
  }
}
