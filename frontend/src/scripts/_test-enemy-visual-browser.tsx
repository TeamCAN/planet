import { useRef } from 'react';
import * as THREE from 'three/webgpu';
import { harness } from './_audit-tps-performance';
import { ProceduralPlayerModel } from '../features/player/components/ProceduralPlayerModel';
import type { RemoteAvatarVisualState } from '../features/player/remoteAvatarCulling';

export async function testEnemyVisual() {
  const fixture = await harness(false);
  const renderer = fixture.current.gl as unknown as THREE.WebGPURenderer;
  const target = new THREE.RenderTarget(960, 640);
  const originalTarget = renderer.getRenderTarget(), original = renderer.renderObject;
  let draws = 0;
  renderer.renderObject = function (...args) { if (args[1] === fixture.current.scene) draws++; return original.apply(this, args); };
  const shots: Uint8Array[] = [], counts: number[] = [], images: Record<string, string> = {};
  function Model({ compact }: { compact: boolean }) {
    const root = useRef<THREE.Group>(null), speed = useRef(0);
    const visual = useRef<RemoteAvatarVisualState>({ visible: false, animationInterval: Infinity });
    return <><directionalLight position={[5, 8, 5]} intensity={2} /><ProceduralPlayerModel rootRef={root} motionSpeedRef={speed}
      bodyColor="#7ddf8e" sampleGround={false} castShadow={false} sharedShaders visualLod compactEnemy={compact} visualStateRef={visual} /></>;
  }
  try {
    fixture.camera.position.set(0, .6, 4); fixture.camera.lookAt(0, -.2, 0);
    fixture.camera.updateMatrixWorld(); renderer.setRenderTarget(target);
    for (const [sampleIndex, compact] of [false, false, true].entries()) {
      fixture.render(<Model key={sampleIndex} compact={compact} />);
      await new Promise(resolve => setTimeout(resolve, 250));
      for (let index = 0; index < 12; index++) fixture.current.advance(await new Promise<number>(resolve => requestAnimationFrame(resolve)) / 1000);
      draws = 0; fixture.current.advance(performance.now() / 1000); counts.push(draws);
      const pixels = new Uint8Array(await renderer.readRenderTargetPixelsAsync(target, 0, 0, 960, 640)); shots.push(pixels);
      const canvas = document.createElement('canvas'); canvas.width = 960; canvas.height = 640;
      canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels), 960, 640), 0, 0);
      images[compact ? 'after' : sampleIndex === 0 ? 'before' : 'control'] = canvas.toDataURL('image/png');
    }
    const compare = (first: Uint8Array, second: Uint8Array) => {
      let foreground = 0, close = 0, totalDiff = 0, maxDiff = 0;
      for (let index = 0; index < first.length; index += 4) {
      if (Math.max(first[index], first[index + 1], first[index + 2], second[index], second[index + 1], second[index + 2]) < 5) continue;
      foreground++; let pixelDiff = 0;
      for (let channel = 0; channel < 3; channel++) { const diff = Math.abs(first[index + channel] - second[index + channel]); totalDiff += diff; pixelDiff = Math.max(pixelDiff, diff); }
      maxDiff = Math.max(maxDiff, pixelDiff); if (pixelDiff <= 2) close++;
    }
      return { foreground, closeFraction: close / foreground, maxDiff, meanDiff: totalDiff / foreground / 3 };
    };
    const result = compare(shots[1], shots[2]), control = compare(shots[0], shots[1]);
    if (counts.join(',') !== '5,5,2') throw new Error(`Expected 5 to 2 submissions, got ${counts}`);
    return { appearanceMatched: result.foreground >= 1000 && result.closeFraction >= .995,
      passed: ['actual WebGPU 5 to 2 model submissions'], counts,
      ...result, control, images };
  } finally { renderer.renderObject = original; renderer.setRenderTarget(originalTarget); target.dispose(); await fixture.close(); }
}
