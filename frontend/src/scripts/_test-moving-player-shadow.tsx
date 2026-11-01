import { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { harness } from './_audit-tps-performance';
import { CSMProvider } from '../features/shadow/CSMProvider';
import { GraphicsCSMShadowNode } from '../features/shadow/GraphicsCSMShadowNode';
import { getEnemyBodyGeometry } from '../features/enemy/enemyVisualGeometry';
import { StandardNodeMaterial } from '../features/graphic/materials/StandardNodeMaterial';

export async function testMovingPlayerShadow() {
  const fixture = await harness(false);
  const renderer = fixture.current.gl as unknown as THREE.WebGPURenderer;
  renderer.shadowMap.enabled = true;
  const shadowFlags = renderer.shadowMap as typeof renderer.shadowMap & { autoUpdate: boolean; needsUpdate: boolean };
  shadowFlags.autoUpdate = false;
  let node: GraphicsCSMShadowNode | undefined, body: THREE.Mesh | null = null;
  let mode: 'full' | 'frozen' | 'near' = 'full';
  function Actors() {
    const ref = useRef<THREE.Mesh>(null);
    useLayoutEffect(() => { body = ref.current; }, []);
    useFrame(() => {
      if (node) node.setShadowUpdatesActive(mode !== 'frozen', mode === 'full');
    }, .99);
    return <><CSMProvider lightDirection={[.4, -1, .3]} lightIntensity={4} />
      <mesh ref={ref} geometry={getEnemyBodyGeometry()} castShadow receiveShadow>
        <StandardNodeMaterial color="#7ddf8e" roughness={.78} />
      </mesh>
      <mesh position={[0, -.76, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[30, 30]} /><StandardNodeMaterial color="#888888" />
      </mesh>
    </>;
  }
  const target = new THREE.RenderTarget(960, 640), previousTarget = renderer.getRenderTarget();
  const captures: Record<string, Uint8Array> = {}, images: Record<string, string> = {};
  const advance = async () => fixture.current.advance(await new Promise<number>(resolve => requestAnimationFrame(resolve)) / 1000);
  const capture = async (name: string) => {
    await advance();
    const pixels = new Uint8Array(await renderer.readRenderTargetPixelsAsync(target, 0, 0, 960, 640)); captures[name] = pixels;
    const canvas = document.createElement('canvas'); canvas.width = 960; canvas.height = 640;
    canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels), 960, 640), 0, 0);
    images[name] = canvas.toDataURL('image/png');
  };
  try {
    fixture.camera.position.set(0, 1, -4); fixture.camera.lookAt(0, 0, 0); fixture.camera.updateMatrixWorld();
    renderer.setRenderTarget(target); fixture.render(<Actors />);
    await new Promise(resolve => setTimeout(resolve, 250));
    for (let index = 0; index < 25; index++) { shadowFlags.needsUpdate = true; await advance(); }
    fixture.current.scene.traverse(object => {
      const shadow = (object as THREE.DirectionalLight).shadow as unknown as { shadowNode?: GraphicsCSMShadowNode } | undefined;
      if (shadow?.shadowNode instanceof GraphicsCSMShadowNode) node = shadow.shadowNode;
    });
    if (!node || !body) throw new Error('Moving player shadow fixture not ready');
    const actor = body as THREE.Mesh;
    mode = 'full'; actor.position.x = -.12; await advance();
    mode = 'frozen'; actor.position.x = .12; await capture('stale');
    mode = 'full'; await capture('reference');
    actor.position.x = -.12; await advance();
    mode = 'near'; actor.position.x = .12; await capture('near-fresh');
    const compare = (name: string) => {
      const reference = captures.reference, sample = captures[name];
      let pixels = 0, changed = 0, maxDiff = 0;
      for (let index = 0; index < reference.length; index += 4) {
        // The green body mask excludes ground-shadow movement from the comparison.
        if (!(reference[index + 1] > reference[index] * 1.3 && reference[index + 1] > reference[index + 2] * 1.2 && reference[index + 1] > 10)) continue;
        pixels++; const diff = Math.max(...[0, 1, 2].map(channel => Math.abs(reference[index + channel] - sample[index + channel])));
        if (diff > 1) changed++; maxDiff = Math.max(maxDiff, diff);
      }
      return { bodyPixels: pixels, changed, maxDiff };
    };
    const stale = compare('stale'), fresh = compare('near-fresh');
    return { reproduced: stale.changed > 20, fixed: fresh.changed === 0 && fresh.bodyPixels > 1000,
      stale, fresh, images, passed: ['moving self-shadow comparison against fully refreshed reference'] };
  } finally { renderer.setRenderTarget(previousTarget); target.dispose(); await fixture.close(); }
}
