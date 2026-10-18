import assert from 'node:assert/strict';
import type { WebGPURenderer } from 'three/webgpu';
import { compileWithoutFrameCopies } from '@/features/graphic/gpuPreparation/sceneViewPreparation';

const originalCopy = () => undefined;
const renderer = { copyFramebufferToTexture: originalCopy } as unknown as WebGPURenderer;

let releaseCompile!: () => void;
const compileGate = new Promise<void>((resolve) => { releaseCompile = resolve; });
const compilation = compileWithoutFrameCopies(renderer, async () => {
  assert.notEqual(renderer.copyFramebufferToTexture, originalCopy);
  await compileGate;
  assert.notEqual(renderer.copyFramebufferToTexture, originalCopy);
  return 'compiled';
});

assert.notEqual(renderer.copyFramebufferToTexture, originalCopy);
releaseCompile();
assert.equal(await compilation, 'compiled');
assert.equal(renderer.copyFramebufferToTexture, originalCopy);

await assert.rejects(
  compileWithoutFrameCopies(renderer, async () => {
    await Promise.resolve();
    throw new Error('compile failed');
  }),
  /compile failed/,
);
assert.equal(renderer.copyFramebufferToTexture, originalCopy);

console.log('PASS: framebuffer copies stay disabled for the complete async compilation');
