import { useRef, useLayoutEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { harness } from './_audit-tps-performance';
import SnowyPlanetWorldRenderer from '../features/planet/snow/rendering/SnowyPlanetWorldRenderer';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
function check(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }

/** Real resident snow LOD/culling/water callbacks, without rendering overhead. */
export async function auditHiddenPlanetWork() {
  const fixture = await harness(false);
  let planet: THREE.Group | null = null;
  function Resident() {
    const ref = useRef<THREE.Group>(null);
    useLayoutEffect(() => { planet = ref.current; }, []);
    useFrame(({ camera, clock }) => {
      camera.position.set(0, 510, 0);
      camera.up.set(0, 1, 0);
      camera.lookAt(Math.sin(clock.elapsedTime) * 10, 500, -30);
    }, -4);
    return <group ref={ref}><SnowyPlanetWorldRenderer physics={false} objectColliders={false} snowShell waterDepthEffects icePlates={false} /></group>;
  }
  const renderer = fixture.current.gl as unknown as THREE.WebGPURenderer;
  const render = renderer.render;
  let depthPasses = 0;
  renderer.render = scene => { if (scene.name === 'water-depth-scene') depthPasses++; };
  const samples = [];
  try {
    fixture.render(<Resident />);
    const deadline = performance.now() + 90000;
    while (performance.now() < deadline) {
      fixture.current.advance(await new Promise<number>(resolve => requestAnimationFrame(resolve)) / 1000);
      const root = fixture.current.scene.getObjectByName('snow-shell-meshes');
      if (planet && root?.userData.prepared) break;
      await wait(50);
    }
    check(planet, 'Resident snow planet did not mount');
    check(fixture.current.scene.getObjectByName('snow-shell-meshes')?.userData.prepared, 'Snow LOD meshes did not finish loading');
    for (const visible of [true, false, true]) {
      // Re-entry must invalidate visibility/LOD work even when a camera is unchanged.
      (planet as THREE.Group).visible = visible;
      depthPasses = 0;
      const sample = await fixture.measure('baseline', 2000);
      const sections = sample.sections;
      const culling = sections['Planet culling']?.meanMs ?? 0;
      const lod = sections['Snow shell LOD']?.meanMs ?? 0;
      if (visible) {
        check('Planet culling' in sections && 'Snow shell LOD' in sections, 'Visible/re-entered planet callbacks must run');
        check(depthPasses > 0, 'Visible/re-entered water must submit depth passes');
      } else {
        check(!('Planet culling' in sections) && !('Snow shell LOD' in sections), 'Hidden resident planet must not run culling or LOD');
        check(!('Water depth render' in sections), 'Hidden water must not submit depth passes');
        check(depthPasses === 0, 'Hidden water submitted a depth pass');
      }
      samples.push({ visible, cpuMeanMs: sample.cpuMeanMs, cullingMs: culling, snowLodMs: lod, depthPasses });
      console.info('resident planet audit', visible, sample.cpuMeanMs, culling, lod);
    }
  } finally { renderer.render = render; await fixture.close(); }
  return { capturedAt: new Date().toISOString(), samples, passed: ['visible callbacks', 'hidden culling/LOD stopped', 'hidden water skipped', 'callbacks resume after re-entry'],
    limitations: ['Actual production snow/vegetation components, physics disabled, render submission stubbed to isolate callbacks; not gameplay FPS.'] };
}
