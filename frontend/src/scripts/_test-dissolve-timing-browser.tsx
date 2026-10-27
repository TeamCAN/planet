/* eslint-disable react-refresh/only-export-components -- Browser fixture exports its test runner beside the R3F driver. */
import { createElement, useLayoutEffect, useRef } from 'react';
import { createRoot, extend, useThree } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { useDissolveEntry } from '../features/graphic/hooks/useDissolveEntry';
import { getRendererBackendName } from '../features/graphic/renderer/rendererCapabilities';

type Advance = (time: number) => void;
const frames = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

function Driver({ material, geometry, ready, complete, replayKey = 0 }: {
  material: THREE.MeshStandardNodeMaterial; geometry: THREE.BufferGeometry;
  ready: (advance: Advance) => void; complete: () => void; replayKey?: number;
}) {
  const group = useRef<THREE.Group>(null);
  useDissolveEntry(group, { duration: 2.6, onComplete: complete, replayKey });
  const advance = useThree(state => state.advance);
  useLayoutEffect(() => { ready(advance); }, [advance, ready]);
  return <group ref={group}><mesh material={material} geometry={geometry} /></group>;
}

export async function testDissolveTiming(forceWebGL: boolean) {
  extend({ Group: THREE.Group, Mesh: THREE.Mesh });
  const samples: { fps: number; completedAtSeconds: number }[] = [];
  let backend = '';
  for (const fps of [15, 30, 60]) {
    const canvas = document.createElement('canvas'); document.body.append(canvas);
    const renderer = new THREE.WebGPURenderer({ canvas, forceWebGL }); await renderer.init();
    backend = getRendererBackendName(renderer);
    const root = createRoot(canvas);
    await root.configure({ gl: renderer, frameloop: 'never', size: { width: 16, height: 16, top: 0, left: 0 } });
    const material = new THREE.MeshStandardNodeMaterial(), geometry = new THREE.BoxGeometry();
    let advance!: Advance, completions = 0;
    const ready = new Promise<void>(resolve => {
      root.render(createElement(Driver, { material, geometry, complete: () => completions++, ready: value => { advance = value; resolve(); } }));
    });
    try {
      await ready; await frames(); await frames();
      if (!material.maskNode) throw new Error('Dissolve hook was not ready');
      advance(0);
      let elapsed = 0;
      for (let frame = 1; frame <= Math.ceil(2.6 * fps) + 2; frame++) {
        elapsed = frame / fps; advance(elapsed);
        if (completions) break;
      }
      if (completions !== 1 || elapsed < 2.6 - 1e-6 || elapsed > 2.6 + 1 / fps + 1e-6) {
        throw new Error(`${fps} FPS reveal completed ${completions} times at ${elapsed}s`);
      }
      advance(elapsed + 1);
      if (completions !== 1) throw new Error('Dissolve completion must run once');
      const mask = material.maskNode, emissive = material.emissiveNode;
      const readyAgain = new Promise<void>(resolve => {
        root.render(createElement(Driver, { material, geometry, replayKey: 1,
          complete: () => completions++, ready: value => { advance = value; resolve(); } }));
      });
      await readyAgain; await frames(); await frames();
      if (material.maskNode !== mask || material.emissiveNode !== emissive) throw new Error('Replay rebuilt dissolve graphs');
      const replayStart = elapsed + 1;
      for (let frame = 1; frame <= Math.ceil(2.6 * fps) + 2; frame++) advance(replayStart + frame / fps);
      if (Number(completions) !== 2) throw new Error(`Replay must complete once: ${completions}`);
      samples.push({ fps, completedAtSeconds: elapsed });
    } finally {
      root.unmount();
      await new Promise<void>(resolve => setTimeout(resolve, 600));
      renderer.dispose();
      canvas.remove();
    }
  }
  return { backend, actualGameplay: false, clock: 'R3F manual advance in seconds', durationSeconds: 2.6, samples };
}
