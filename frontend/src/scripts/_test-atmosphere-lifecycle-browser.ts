import { createElement, Fragment, Suspense, useLayoutEffect } from 'react';
import { createRoot, extend, useThree } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import { createWorld } from 'koota';
import { WorldProvider } from 'koota/react';
import * as THREE from 'three/webgpu';
import { SnowAtmosphere } from '../features/planet/snow/rendering/SnowAtmosphere';
import { getRendererBackendName } from '../features/graphic/renderer/rendererCapabilities';
import WorldTick from '../global/lifecycles/WorldTick';
import { ThreeRef } from '../core/traits/ThreeRef';
import { ReceivesPlanetLightBounce } from '../core/traits/ReceivesPlanetLightBounce';

type Advance = (time: number) => void;
function Ready({ lobby, ready }: { lobby: boolean; ready: (advance: Advance) => void }) {
  const scene = useThree(state => state.scene);
  const advance = useThree(state => state.advance);
  useLayoutEffect(() => { queueMicrotask(() => ready(advance)); }, [scene, lobby, ready, advance]);
  return null;
}

/** Exercise the real React/R3F fog lifecycle, rather than a manually constructed Fog. */
export async function testAtmosphereLifecycleBrowser(forceWebGL: boolean) {
  extend({ Fog: THREE.Fog });
  const canvas = document.createElement('canvas'); document.body.replaceChildren(canvas);
  const renderer = new THREE.WebGPURenderer({ canvas, forceWebGL }); await renderer.init();
  renderer.setSize(64, 64);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(75, 1, .1, 100);
  const geometry = new THREE.BoxGeometry(), material = new THREE.MeshStandardNodeMaterial({ color: '#66aa66' });
  const mesh = new THREE.Mesh(geometry, material); mesh.position.z = -4;
  scene.add(mesh, new THREE.HemisphereLight(0xffffff, 0x444444, 1));
  const world = createWorld(); world.spawn(ThreeRef(mesh), ReceivesPlanetLightBounce());
  const root = createRoot(canvas);
  await root.configure({ gl: renderer, scene, camera, frameloop: 'never', size: { width: 64, height: 64, top: 0, left: 0 } });
  const mount = (lobby: boolean) => new Promise<Advance>(resolve => {
    root.render(createElement(WorldProvider, { world, children: createElement(Suspense, { fallback: null },
      createElement(Physics, { paused: true, children: createElement(Fragment, null,
        createElement(WorldTick, { active: !lobby }), createElement(SnowAtmosphere, { lobby, landingTransition: true }),
        createElement(Ready, { lobby, ready: resolve })) })) }));
  });
  const backend = renderer.backend as unknown as { createRenderPipeline: (...args: unknown[]) => void };
  const original = backend.createRenderPipeline;
  let recreatedPipelines = 0;
  try {
    const advance = await mount(true);
    advance(performance.now() / 1000);
    if (!material.emissiveNode) throw new Error('Inactive loading did not install the final planet bounce shader');
    const materialVersion = material.version;
    if (!scene.fog) throw new Error('Atmosphere fixture did not attach fog');
    const fog = scene.fog;
    renderer.render(scene, camera);
    backend.createRenderPipeline = function (...args) { recreatedPipelines++; return original.apply(this, args); };
    for (const lobby of [false, true, false]) {
      const advance = await mount(lobby);
      advance(performance.now() / 1000);
      if (scene.fog !== fog) throw new Error('Lobby/gameplay transition replaced the prepared Fog object');
      if (material.version !== materialVersion) throw new Error('Gameplay activation changed the prepared material graph');
      renderer.render(scene, camera);
    }
    if (recreatedPipelines !== 0) throw new Error(`Fog transition recreated ${recreatedPipelines} pipelines`);
    return { backend: getRendererBackendName(renderer), recreatedPipelines,
      passed: ['final bounce graph installed while gameplay is inactive', 'no material changes on activation', 'persistent fog identity through lobby/gameplay/reentry', 'no shader pipelines recreated by atmosphere transition'] };
  } finally {
    backend.createRenderPipeline = original; root.unmount();
    await new Promise(resolve => setTimeout(resolve, 600));
    geometry.dispose(); material.dispose(); renderer.dispose(); world.destroy();
  }
}
