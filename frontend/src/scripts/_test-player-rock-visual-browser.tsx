/* eslint-disable react-refresh/only-export-components -- Browser runner exercises the actual animation hook. */
import { useLayoutEffect, type RefObject } from 'react';
import { createRoot, extend, useThree } from '@react-three/fiber';
import { Physics, useRapier } from '@react-three/rapier';
import * as THREE from 'three/webgpu';
import { ColliderDesc, type World } from '@dimforge/rapier3d-compat';
import { useProceduralPlayerAnimation } from '../features/player/hooks/useProceduralPlayerAnimation';
import { COLLISION_GROUPS } from '../global/constants';

function Driver({ root, slime, ready, jump, resetKey }: {
  root: RefObject<THREE.Group>; slime: RefObject<THREE.Group>; ready: (world: World, advance: (time: number) => void) => void;
  jump: RefObject<{ isGrounded: boolean; verticalVelocity: number }>; resetKey: number;
}) {
  const { world } = useRapier();
  const advance = useThree(state => state.advance);
  useLayoutEffect(() => ready(world, advance), [world, ready, advance]);
  useProceduralPlayerAnimation({ rootRef: root, slimeRef: slime, faceRef: { current: null },
    motionSpeedRef: { current: 0 }, jumpMotionRef: jump, bodyHalfHeight: .7, colliderBottom: -1, resetKey });
  return <primitive object={root.current} />;
}

export async function testPlayerRockVisual(forceWebGL: boolean) {
  extend({ Group: THREE.Group });
  const canvas = document.createElement('canvas'); document.body.append(canvas);
  const renderer = new THREE.WebGPURenderer({ canvas, forceWebGL }); await renderer.init();
  const fiber = createRoot(canvas);
  await fiber.configure({ gl: renderer, frameloop: 'never', size: { width: 16, height: 16, top: 0, left: 0 } });
  const root = { current: new THREE.Group() }, slime = { current: new THREE.Group() };
  const geometry = new THREE.BoxGeometry(1.4, 1.4, 1.4), material = new THREE.MeshBasicNodeMaterial();
  const body = new THREE.Mesh(geometry, material); slime.current.add(body); root.current.add(slime.current);
  const jump = { current: { isGrounded: true, verticalVelocity: 0 } };
  let world: World | null = null;
  let advance!: (time: number) => void;
  const ready = (value: World, tick: (time: number) => void) => { world = value; advance = tick; };
  const render = (resetKey: number) => fiber.render(<Physics gravity={[0, 0, 0]}>
    <Driver root={root} slime={slime} ready={ready} jump={jump} resetKey={resetKey} />
  </Physics>);
  const settleReact = () => new Promise(resolve => setTimeout(resolve, 100));
  let time = 0;
  const bounds = new THREE.Box3();
  const frame = () => { advance(time += 1 / 60); root.current.updateWorldMatrix(true, true); bounds.setFromObject(body); return bounds.min.y; };
  const assert = (value: boolean, label: string) => { if (!value) throw new Error(label); };
  const samples: { scenario: string; minimumBodyY: number }[] = [];
  try {
    root.current.position.set(0, 501.01, 0); render(0);
    const started = performance.now();
    while (!world) { if (performance.now() - started > 10000) throw new Error('Physics fixture timed out'); await settleReact(); }
    const physics = world as World;
    physics.createCollider(ColliderDesc.cuboid(20, .5, 20).setTranslation(0, 499.5, 0).setCollisionGroups(COLLISION_GROUPS.GROUND));
    physics.createCollider(ColliderDesc.cuboid(2, .5, 2).setTranslation(0, 500.5, 0).setCollisionGroups(COLLISION_GROUPS.OBSTACLE));
    physics.step();
    // Warm the previous terrain pose away from the slab, then land on its top.
    root.current.position.x = 5;
    for (let i = 0; i < 60; i++) frame();
    for (const scenario of ['landing from terrain', 'airborne above slab', 'respawn on slab']) {
      root.current.position.set(0, 502.01, 0);
      jump.current.isGrounded = scenario !== 'airborne above slab';
      if (scenario === 'respawn on slab') { render(1); await settleReact(); }
      let minimumBodyY = Infinity;
      for (let i = 0; i < 90; i++) minimumBodyY = Math.min(minimumBodyY, frame());
      assert(minimumBodyY >= 500.99, `${scenario}: rendered body penetrated slab top 501 (bottom ${minimumBodyY})`);
      samples.push({ scenario, minimumBodyY });
    }
    return { forceWebGL, actualGameplay: false, fixture: 'actual animation hook with terrain below solid slab', samples };
  } finally {
    fiber.unmount(); await new Promise(resolve => setTimeout(resolve, 600));
    geometry.dispose(); material.dispose(); renderer.dispose(); canvas.remove();
  }
}
