/* eslint-disable react-refresh/only-export-components -- R3F fixture and browser runner share this module. */
import { useLayoutEffect } from 'react';
import { createRoot, extend, useThree } from '@react-three/fiber';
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
import SnowballRenderer from '../features/snowball/SnowballRenderer';
import { SnowballRef } from '../core/traits/SnowballRef';
import { INITIAL_SNOWBALL_SCORE } from '../features/snowball/score';

const wait = (ms = 50) => new Promise<void>(resolve => setTimeout(resolve, ms));
async function until(condition: () => boolean, label: string) {
  const start = performance.now();
  while (!condition()) {
    if (performance.now() - start > 10000) throw new Error(`Timed out: ${label}`);
    await wait();
  }
}
function Probe({ ready }: { ready: (world: World, scene: THREE.Scene) => void }) {
  const { world } = useRapier();
  const scene = useThree(state => state.scene);
  useLayoutEffect(() => ready(world, scene), [world, scene, ready]);
  return null;
}

export async function testRetainedPlayerCollision(forceWebGL: boolean, snow = false) {
  extend({ Object3D: THREE.Object3D, Group: THREE.Group, Mesh: THREE.Mesh, Points: THREE.Points, PointLight: THREE.PointLight,
    BoxGeometry: THREE.BoxGeometry, ExtrudeGeometry: THREE.ExtrudeGeometry, SphereGeometry: THREE.SphereGeometry, OctahedronGeometry: THREE.OctahedronGeometry,
    MeshBasicMaterial: THREE.MeshBasicMaterial, MeshStandardMaterial: THREE.MeshStandardMaterial });
  const ecs = createWorld();
  const canvas = document.createElement('canvas'); document.body.append(canvas);
  const renderer = new THREE.WebGPURenderer({ canvas, forceWebGL }); await renderer.init();
  const root = createRoot(canvas);
  await root.configure({ gl: renderer, frameloop: 'never', size: { width: 16, height: 16, top: 0, left: 0 } });
  let physics: World | null = null;
  let scene: THREE.Scene | null = null;
  const ready = (world: World, value: THREE.Scene) => { physics = world; scene = value; };
  const render = (sequence: number, pending = false) => root.render(
    <WorldProvider world={ecs}><Physics gravity={[0, 0, 0]}>
      <Probe ready={ready} />
      <PlayerRenderer position={[0, 520, 0]} spawnSequence={sequence} spawnPending={pending}>
        {snow && <SnowballRenderer spawnSequence={sequence} spawnPending={pending} />}
      </PlayerRenderer>
    </Physics></WorldProvider>,
  );
  const assert = (condition: unknown, label: string) => { if (!condition) throw new Error(label); };
  const samples: { sequence: number; landingY: number }[] = [];
  let retainedBody: RigidBody | null = null;
  useSceneStore.setState({ currentScene: snow ? 'PLANET' : 'EMBER_PLANET' });
  usePlayerDeathStore.getState().markAlive();
  useLoadingStore.getState().beginPlayerSpawn();
  try {
    render(0);
    await until(() => physics !== null && ecs.query(IsPlayer, CharacterRef).length === 1, 'initial player');
    const world = physics!;
    const trail = snow ? scene!.getObjectByName('snowball-skid-marks')!.children[0] as THREE.Mesh : null;
    const geometry = trail?.geometry, material = trail?.material;
    let previousBallId = '';
    let snowballBody: RigidBody | null = null;
    world.createCollider(ColliderDesc.cuboid(2, 2, 2).setTranslation(0, 515, 0).setCollisionGroups(COLLISION_GROUPS.OBSTACLE));
    for (let sequence = 0; sequence < 4; sequence++) {
      if (sequence) {
        usePlayerDeathStore.getState().triggerDeath('environment');
        await until(() => !retainedBody!.collider(0).isEnabled(), 'death disables capsule');
        render(sequence, true);
        await until(() => ecs.query(IsPlayer, CharacterRef).length === 0 && !retainedBody!.isEnabled(), 'pending spawn releases controller');
        if (snow) {
          assert(ecs.query(SnowballRef).length === 1, 'pending respawn keeps one snowball');
          ecs.query(SnowballRef).updateEach(([ball]) => assert(!ball.rigidBody.isEnabled(), 'pending snowball body must be disabled'));
          assert(trail!.geometry.drawRange.count === 0 && !trail!.visible, 'new life clears old tracks before reveal');
        }
        useLoadingStore.getState().beginPlayerSpawn();
        usePlayerDeathStore.getState().markAlive();
        render(sequence);
        await until(() => ecs.query(IsPlayer, CharacterRef).length === 1, 'respawn recreates controller');
      }
      world.step();
      assert(world.characterControllers.size === 1, 'exactly one character controller per life');
      if (snow) {
        assert(ecs.query(SnowballRef).length === 1, 'exactly one local snowball per life');
        ecs.query(SnowballRef).updateEach(([ball]) => {
          if (snowballBody) assert(ball.rigidBody === snowballBody, 'snowball rigid body must survive respawn');
          assert(ball.rigidBody.isEnabled(), 'spawned snowball body must be enabled');
          assert(ball.id !== previousBallId, 'each life needs a new network snowball ID');
          assert(ball.score === INITIAL_SNOWBALL_SCORE && ball.currentVelocity === 0, 'new life must reset snowball score and motion');
          previousBallId = ball.id; snowballBody = ball.rigidBody;
          ball.setScore(200); ball.currentVelocity = 12;
        });
        assert(trail!.geometry === geometry && trail!.material === material, 'respawn must retain trail GPU resources');
        trail!.geometry.setDrawRange(0, 42); trail!.visible = true;
      }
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
    return { forceWebGL, actualGameplay: false, fixture: snow ? 'retained Snow player, ball and track with fixed rock proxy' : 'retained PlayerRenderer with fixed rock proxy', samples };
  } finally {
    root.unmount(); await wait(600);
    renderer.dispose(); canvas.remove(); ecs.destroy();
  }
}
