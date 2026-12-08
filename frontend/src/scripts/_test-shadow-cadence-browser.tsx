import * as THREE from 'three/webgpu';
import { harness } from './_audit-tps-performance';
import { sampleEmberElevation } from '../features/planet/ember/emberTerrain';
import { GraphicsCSMShadowNode } from '../features/shadow/GraphicsCSMShadowNode';
import * as profiler from '../global/utils/cpuFrameProfiler';

function check(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
export async function testShadowCadence() {
  const fixture = await harness(true);
  const renderer = fixture.current.gl as unknown as THREE.WebGPURenderer;
  const shadowState = renderer.shadowMap as typeof renderer.shadowMap & { autoUpdate: boolean; needsUpdate: boolean };
  let node: GraphicsCSMShadowNode | undefined;
  try {
    const up = new THREE.Vector3(504, 94, 34).normalize();
    const terrain = up.clone().multiplyScalar(500 + sampleEmberElevation(up.x, up.y, up.z));
    const forward = new THREE.Vector3(0, 0, -1).projectOnPlane(up).normalize();
    fixture.camera.position.copy(terrain).addScaledVector(up, 5).addScaledVector(forward, -8);
    fixture.camera.up.copy(up); fixture.camera.lookAt(terrain.clone().addScaledVector(forward, 28));
    shadowState.autoUpdate = false;
    const advance = async (requested: boolean) => {
      shadowState.needsUpdate = requested;
      profiler.beginCpuFrame();
      fixture.current.advance(await new Promise<number>(resolve => requestAnimationFrame(resolve)) / 1000);
      profiler.finishCpuFrame();
    };
    for (let i = 0; i < 30; i++) await advance(true);
    fixture.current.scene.traverse(object => {
      const candidate = (object as THREE.DirectionalLight).shadow as unknown as { shadowNode?: GraphicsCSMShadowNode } | undefined;
      if (candidate?.shadowNode instanceof GraphicsCSMShadowNode) node = candidate.shadowNode;
    });
    check(node && node.lights.length === 3, 'Three real CSM cascades required');
    const capturePose = () => node!.lights.map(light => ({ position: light.position.toArray(), matrix: light.shadow!.camera.matrixWorld.toArray() }));
    profiler.setCpuFrameProfilerActive(true);
    await advance(true);
    const captured = JSON.stringify(capturePose());
    fixture.camera.position.addScaledVector(forward, .1);
    await advance(false);
    check(JSON.stringify(capturePose().slice(1)) === JSON.stringify(JSON.parse(captured).slice(1)), 'Reused far maps must retain cascade cameras and light positions');
    await advance(true);
    await advance(false);
    const capture = profiler.readCpuProfileCapture();
    const draws = capture.frames.map(frame => frame.counters['Shadow/aux render draws'] ?? 0);
    check(draws.length === 4 && draws[0] > draws[1] && draws[1] > 0 && draws[2] > draws[3] && draws[3] > 0, `Expected full/near/full/near cadence, got ${draws}`);
    for (const index of [1, 3]) {
      const counters = capture.frames[index].counters;
      check((counters['planet-csm-shadow-0 draws'] ?? 0) > 0, 'Near character shadows update every frame');
      check((counters['planet-csm-shadow-1 draws'] ?? 0) === 0 && (counters['planet-csm-shadow-2 draws'] ?? 0) === 0, 'Far maps keep their cadence');
    }
    fixture.camera.position.addScaledVector(forward, 10);
    await advance(false);
    const teleported = profiler.readCpuProfileCapture().frames.at(-1)!;
    check((teleported.counters['Shadow/aux render draws'] ?? 0) > 0, 'Teleport must refresh without a renderer request');
    return { passed: ['real full/near/full/near cascade cadence', 'frozen far cascade transforms', 'near character map updated every frame', 'fresh maps after teleport'], shadowDraws: draws };
  } finally { profiler.setCpuFrameProfilerActive(false); await fixture.close(); }
}
