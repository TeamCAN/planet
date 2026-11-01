import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { harness } from './_audit-tps-performance';
import { CSMProvider } from '../features/shadow/CSMProvider';
import { GraphicsCSMShadowNode } from '../features/shadow/GraphicsCSMShadowNode';
import { getSharedNoisySnowballGeometry } from '../features/snowball/utils/createNoisySnowballGeometry';
import { SnowballMaterial } from '../features/graphic/materials/SnowballMaterial';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import * as profiler from '../global/utils/cpuFrameProfiler';

export async function testMovingSnowballShadow() {
  const fixture = await harness(false);
  const renderer = fixture.current.gl as unknown as THREE.WebGPURenderer;
  renderer.shadowMap.enabled = true;
  const flags = renderer.shadowMap as typeof renderer.shadowMap & { autoUpdate: boolean; needsUpdate: boolean };
  flags.autoUpdate = false;
  let node: GraphicsCSMShadowNode | undefined;
  let actor: THREE.Mesh | null = null;
  let mode: 'full' | 'legacy' | 'current' = 'full';
  function Actors() {
    useFrame(() => { flags.needsUpdate = mode === 'full'; }, -.5);
    useFrame(() => { if (mode === 'legacy') node?.setShadowUpdatesActive(true, false); }, .99);
    return <><CSMProvider lightDirection={[.4, -1, -.3]} lightIntensity={4} />
      <mesh ref={mesh => { actor = mesh; }} geometry={getSharedNoisySnowballGeometry()} castShadow receiveShadow>
        <SnowballMaterial color="#7ddf8e" />
      </mesh></>;
  }
  const target = new THREE.RenderTarget(960, 640), previousTarget = renderer.getRenderTarget();
  const advance = async () => fixture.current.advance(await new Promise<number>(resolve => requestAnimationFrame(resolve)) / 1000);
  const capture = async () => {
    await advance();
    return new Uint8Array(await renderer.readRenderTargetPixelsAsync(target, 0, 0, 960, 640));
  };
  const compare = (reference: Uint8Array, sample: Uint8Array) => {
    let bodyPixels = 0, changed = 0, maxDiff = 0;
    for (let i = 0; i < reference.length; i += 4) {
      if (!(reference[i + 1] > reference[i] * 1.15 && reference[i + 1] > reference[i + 2] * 1.1 && reference[i + 1] > 10)) continue;
      bodyPixels++;
      const difference = Math.max(...[0, 1, 2].map(channel => Math.abs(reference[i + channel] - sample[i + channel])));
      if (difference > 1) changed++;
      maxDiff = Math.max(maxDiff, difference);
    }
    return { bodyPixels, changed, maxDiff };
  };
  const samples = [], images: Record<string, string> = {};
  try {
    useSceneStore.setState({ currentScene: 'PLANET' });
    fixture.current.scene.fog = null;
    fixture.camera.position.set(0, 0, 0); fixture.camera.lookAt(0, 0, 1); fixture.camera.updateMatrixWorld();
    renderer.setRenderTarget(target); fixture.render(<Actors />);
    await new Promise(resolve => setTimeout(resolve, 200));
    for (let i = 0; i < 25; i++) await advance();
    fixture.current.scene.traverse(object => {
      const shadow = (object as THREE.DirectionalLight).shadow as unknown as { shadowNode?: GraphicsCSMShadowNode } | undefined;
      if (shadow?.shadowNode instanceof GraphicsCSMShadowNode) node = shadow.shadowNode;
    });
    if (!node || !actor) throw new Error('Snowball shadow fixture not ready');
    const ball = actor as THREE.Mesh;
    for (const scene of ['PLANET', 'SNOW']) for (const [depth, radius] of [[10, .5], [40, 3], [90, 5]]) {
      useSceneStore.setState({ currentScene: scene });
      ball.scale.setScalar(radius);
      const pose = (moved: boolean) => { ball.position.set(moved ? .35 : -.35, 0, depth); ball.rotation.set(0, 0, moved ? .4 : 0); };
      mode = 'full'; pose(false); await advance();
      mode = 'legacy'; pose(true); const stale = await capture();
      mode = 'full'; const reference = await capture();
      pose(false); await advance();
      mode = 'current'; pose(true);
      profiler.setCpuFrameProfilerActive(true); profiler.beginCpuFrame();
      const fresh = await capture(); profiler.finishCpuFrame();
      const counters = profiler.readCpuProfileCapture().frames.at(-1)!.counters;
      profiler.setCpuFrameProfilerActive(false);
      const draws = node.lights.map((_, index) => counters[`planet-csm-shadow-${index} draws`] ?? 0);
      const old = compare(reference, stale), current = compare(reference, fresh);
      samples.push({ scene, depth, radius, stale: old, fresh: current, draws,
        fullRefresh: (counters['Shadow full refresh'] ?? 0) > 0 });
      if (depth === 40 && scene === 'PLANET') {
        for (const [name, pixels] of Object.entries({ stale, reference, fresh })) {
          const canvas = document.createElement('canvas'); canvas.width = 960; canvas.height = 640;
          canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels), 960, 640), 0, 0);
          images[name] = canvas.toDataURL('image/png');
        }
      }
    }
    return { reproduced: samples.some(sample => sample.depth > 25 && sample.stale.changed > 10),
      fixed: samples.every(sample => sample.fresh.bodyPixels > 100 && sample.fresh.changed === 0 && sample.fullRefresh && sample.draws.some(draws => draws > 0)), samples, images };
  } finally { profiler.setCpuFrameProfilerActive(false); renderer.setRenderTarget(previousTarget); target.dispose(); await fixture.close(); }
}
