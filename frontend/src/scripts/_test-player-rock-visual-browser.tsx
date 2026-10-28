/* eslint-disable react-refresh/only-export-components -- Browser runner exercises the actual animation hook. */
import { useLayoutEffect, type RefObject } from 'react';
import { createRoot, extend, useThree } from '@react-three/fiber';
import { Physics, useRapier } from '@react-three/rapier';
import * as THREE from 'three/webgpu';
import { ColliderDesc, type World } from '@dimforge/rapier3d-compat';
import { ProceduralPlayerModel } from '../features/player/components/ProceduralPlayerModel';
import { COLLISION_GROUPS } from '../global/constants';

function Driver({ root, ready, jump, resetKey }: {
  root: RefObject<THREE.Group>; ready: (world: World, advance: (time: number) => void) => void;
  jump: RefObject<{ isGrounded: boolean; verticalVelocity: number }>; resetKey: number;
}) {
  const { world } = useRapier();
  const advance = useThree(state => state.advance);
  useLayoutEffect(() => ready(world, advance), [world, ready, advance]);
  return <ProceduralPlayerModel rootRef={root} motionSpeedRef={{ current: 0 }} jumpMotionRef={jump} animationKey={resetKey} />;
}

export async function testPlayerRockVisual(forceWebGL: boolean) {
  extend({ Group: THREE.Group, Mesh: THREE.Mesh, BoxGeometry: THREE.BoxGeometry, ExtrudeGeometry: THREE.ExtrudeGeometry });
  const canvas = document.createElement('canvas'); document.body.append(canvas);
  const renderer = new THREE.WebGPURenderer({ canvas, forceWebGL }); await renderer.init();
  const fiber = createRoot(canvas);
  await fiber.configure({ gl: renderer, frameloop: 'never', size: { width: 16, height: 16, top: 0, left: 0 } });
  const root = { current: new THREE.Group() };
  let body!: THREE.Mesh;
  const jump = { current: { isGrounded: true, verticalVelocity: 0 } };
  let world: World | null = null;
  let advance!: (time: number) => void;
  const ready = (value: World, tick: (time: number) => void) => { world = value; advance = tick; };
  const render = (resetKey: number) => fiber.render(<Physics gravity={[0, 0, 0]}>
    <Driver root={root} ready={ready} jump={jump} resetKey={resetKey} />
  </Physics>);
  const settleReact = () => new Promise(resolve => setTimeout(resolve, 100));
  let time = 0;
  const bounds = new THREE.Box3();
  const frame = () => { advance(time += 1 / 60); root.current.updateWorldMatrix(true, true); bounds.setFromObject(body); return bounds.min.y; };
  const assert = (value: boolean, label: string) => { if (!value) throw new Error(label); };
  const samples: { scenario: string; minimumBodyY: number }[] = [];
  try {
    render(0);
    const started = performance.now();
    while (!world) { if (performance.now() - started > 10000) throw new Error('Physics fixture timed out'); await settleReact(); }
    const physics = world as World;
    root.current.traverse(object => { if (!body && object instanceof THREE.Mesh) body = object; });
    assert(Boolean(body), 'actual player body mesh must be mounted');
    physics.createCollider(ColliderDesc.cuboid(20, .5, 20).setTranslation(0, 499.5, 0).setCollisionGroups(COLLISION_GROUPS.GROUND));
    physics.createCollider(ColliderDesc.cuboid(2, .5, 2).setTranslation(0, 500.5, 0).setCollisionGroups(COLLISION_GROUPS.OBSTACLE));
    physics.step();
    // Warm the previous terrain pose away from the slab, then land on its top.
    root.current.position.set(5, 501.01, 0);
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
    root.current.position.set(5, 501.01, 0);
    let terrainBodyY = 0;
    for (let i = 0; i < 90; i++) terrainBodyY = frame();
    assert(Math.abs(terrainBodyY - 500.01) < .02, `returning to terrain must not leave the body hovering (${terrainBodyY})`);
    samples.push({ scenario: 'return to terrain', minimumBodyY: terrainBodyY });
    return { forceWebGL, actualGameplay: false, fixture: 'actual ProceduralPlayerModel with terrain below solid slab', samples };
  } finally {
    fiber.unmount(); await new Promise(resolve => setTimeout(resolve, 600));
    renderer.dispose(); canvas.remove();
  }
}
