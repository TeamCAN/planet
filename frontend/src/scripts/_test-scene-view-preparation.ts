import assert from 'node:assert/strict';
import type { WebGPURenderer } from 'three/webgpu';
import { FramebufferTexture, RenderTarget, HalfFloatType } from 'three';
import { compileWithoutFrameCopies } from '@/features/graphic/gpuPreparation/sceneViewPreparation';

const originalCopy = () => undefined;
const target = new RenderTarget(16, 16, { type: HalfFloatType });
const texture = new FramebufferTexture(16, 16);
let allocations = 0;
const renderer = {
  copyFramebufferToTexture: originalCopy,
  getRenderTarget: () => target,
  _textures: { updateTexture: (value: unknown, options: { renderTarget: unknown }) => {
    assert.equal(value, texture);
    assert.equal(options.renderTarget, target);
    allocations++;
  } },
} as unknown as WebGPURenderer;
let releaseCompile!: () => void;
const compileGate = new Promise<void>((resolve) => { releaseCompile = resolve; });
const compilation = compileWithoutFrameCopies(renderer, async () => {
  renderer.copyFramebufferToTexture(texture);
  await compileGate;
  assert.equal(renderer.copyFramebufferToTexture, originalCopy);
  return 'compiled';
});
assert.equal(renderer.copyFramebufferToTexture, originalCopy);
assert.equal(allocations, 1);
await compileWithoutFrameCopies(renderer, () => { renderer.copyFramebufferToTexture(texture); });
assert.equal(renderer.copyFramebufferToTexture, originalCopy);
assert.equal(allocations, 2);
releaseCompile();
assert.equal(await compilation, 'compiled');
for (const operation of [
  () => { throw new Error('compile failed'); },
  async () => { await Promise.resolve(); throw new Error('compile failed'); },
]) {
  await assert.rejects(compileWithoutFrameCopies(renderer, operation), /compile failed/);
  assert.equal(renderer.copyFramebufferToTexture, originalCopy);
}
console.log('PASS: compile prepares target-formatted textures and restores copies before async waits');
