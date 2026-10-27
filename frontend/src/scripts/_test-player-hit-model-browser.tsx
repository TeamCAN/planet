import { Suspense, createRef } from 'react';
import { createRoot, extend } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import * as THREE from 'three/webgpu';
import { ProceduralPlayerModel } from '../features/player/components/ProceduralPlayerModel';
import { usePlayerHitStore } from '../features/player/damage/usePlayerHitStore';
import { getRendererBackendName } from '../features/graphic/renderer/rendererCapabilities';

const frames = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
export async function testPlayerHitModel(forceWebGL: boolean) {
  extend({ Group: THREE.Group, Mesh: THREE.Mesh, BoxGeometry: THREE.BoxGeometry, ExtrudeGeometry: THREE.ExtrudeGeometry, Object3D: THREE.Object3D, AmbientLight: THREE.AmbientLight });
  const assert = (value: unknown, message: string) => { if (!value) throw new Error(message); };
  const canvas = document.createElement('canvas'); document.body.append(canvas);
  const renderer = new THREE.WebGPURenderer({ canvas, forceWebGL }); await renderer.init();
  const backend = getRendererBackendName(renderer);
  assert(forceWebGL || backend === 'webgpu', 'actual WebGPU is required');
  const root = createRoot(canvas);
  let advance!: (time: number) => void;
  await root.configure({ onCreated: state => { advance = state.advance; state.camera.layers.enableAll(); }, gl: renderer, frameloop: 'never', size: { width: 320, height: 240, top: 0, left: 0 },
    camera: { position: [0, 1, 6], fov: 45 } });
  const model = createRef<THREE.Group>(), other = createRef<THREE.Group>();
  const weapon = createRef<THREE.Group>(), material = createRef<THREE.MeshStandardNodeMaterial>();
  const speed = { current: 0 };
  const render = (dead = false) => root.render(<Suspense fallback={null}>
    <Physics paused gravity={[0, 0, 0]}>
      <ambientLight intensity={2} />
      <group position={[-1.1, 0, 0]}><ProceduralPlayerModel rootRef={model} primaryMaterialRef={material} weaponAnchorRef={weapon}
        motionSpeedRef={speed} sampleGround={false} hitPlayerId="fixture-local" isDead={dead} /></group>
      <group position={[1.1, 0, 0]}><ProceduralPlayerModel rootRef={other} motionSpeedRef={speed} sampleGround={false}
        hitPlayerId="fixture-remote" bodyColor="#55aa55" /></group>
    </Physics>
  </Suspense>);
  let tick = 0;
  const step = () => advance(tick += 1 / 60);
  const store = usePlayerHitStore.getState();
  try {
    render();
    for (let i = 0; i < 200 && !model.current; i++) await new Promise(resolve => setTimeout(resolve, 50));
    assert(model.current && other.current && material.current && weapon.current, 'production models must mount');
    await frames(); step();
    const reaction = model.current!.getObjectByName('player-hit-reaction')!;
    const remoteReaction = other.current!.getObjectByName('player-hit-reaction')!;
    assert(weapon.current!.parent !== reaction, 'weapon anchor must be outside hit transform');
    store.push('fixture-local', new THREE.Vector3(0, 0, 1), 30);
    // Use an impact-time snapshot to inspect the same phase on both backends.
    usePlayerHitStore.setState(state => ({ hits: { ...state.hits,
      'fixture-local': { ...state.hits['fixture-local'], createdAt: performance.now() - 60 } } }));
    step();
    assert(material.current!.userData.blink.hitFlash > 0, 'production material must receive flash');
    assert(reaction.scale.y < 1 && Math.abs(reaction.rotation.x) > 0, 'production model must react');
    assert(remoteReaction.scale.y === 1, 'other model must remain neutral');
    const screenshot = canvas.toDataURL('image/png');
    store.push('fixture-local', null, 10); step();
    assert(reaction.scale.y === 1 && reaction.rotation.x === 0, 'unknown direction must only flash');
    usePlayerHitStore.setState(state => ({ hits: { ...state.hits,
      'fixture-local': { ...state.hits['fixture-local'], createdAt: performance.now() - 1000 } } }));
    step();
    assert(material.current!.userData.blink.hitFlash === 0 && reaction.scale.y === 1, 'expired reaction must restore');
    store.push('fixture-local', new THREE.Vector3(1, 0, 0), 30);
    render(true); await frames(); step();
    assert(material.current!.userData.blink.hitFlash === 0 && reaction.rotation.z === 0, 'death must suppress hits');
    return { backend, screenshot, actualGameplay: false, fixture: 'production R3F models inside Rapier',
      passed: ['model and material integration', 'weapon anchor isolation', 'per-model state isolation',
        'unknown direction flash only', 'expired state restoration', 'death priority'] };
  } finally {
    store.clear(); root.unmount();
    await new Promise(resolve => setTimeout(resolve, 600)); renderer.dispose(); canvas.remove();
  }
}
