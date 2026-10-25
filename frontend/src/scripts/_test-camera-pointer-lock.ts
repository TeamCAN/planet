import assert from 'node:assert/strict';
import { requestCameraPointerLock } from '../features/camera/requestCameraPointerLock';
import { getActiveCameraCanvas, registerCameraCanvas } from '../features/camera/activeCameraCanvas';

const doc = Object.assign(new EventTarget(), { pointerLockElement: null as object | null });
Object.defineProperty(globalThis, 'document', { configurable: true, value: doc });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: '', maxTouchPoints: 0 } });
const canvas = { isConnected: true, requestPointerLock: (_options?: object): Promise<void> | void => {} };
const element = canvas as HTMLCanvasElement;
let calls = 0;

canvas.requestPointerLock = () => {
  calls++;
  return Promise.resolve().then(() => { doc.pointerLockElement = canvas; });
};
assert.equal(await requestCameraPointerLock(element), 'locked');
assert.equal(calls, 1);
assert.equal(await requestCameraPointerLock(element), 'locked');
assert.equal(calls, 1, 'already locked skips request');

doc.pointerLockElement = null;
canvas.requestPointerLock = options => {
  if (options) return Promise.reject(new Error('raw input unsupported'));
  // Legacy void-returning implementations complete through pointerlockchange.
  queueMicrotask(() => {
    doc.pointerLockElement = canvas;
    doc.dispatchEvent(new Event('pointerlockchange'));
  });
};
assert.equal(await requestCameraPointerLock(element), 'locked', 'raw failure falls back to legacy lock');
doc.pointerLockElement = null;
calls = 0;
canvas.requestPointerLock = () => {
  calls++;
  throw new Error('denied');
};
assert.equal(await requestCameraPointerLock(element), 'failed');
assert.equal(calls, 2, 'one fallback only');
canvas.isConnected = false;
assert.equal(await requestCameraPointerLock(element), 'failed');
assert.equal(calls, 2, 'detached canvas is never requested');

canvas.isConnected = true;
const unregisterOld = registerCameraCanvas(element);
const replacement = { isConnected: true } as HTMLCanvasElement;
const unregisterNew = registerCameraCanvas(replacement);
unregisterOld();
assert.equal(getActiveCameraCanvas(), replacement, 'old cleanup preserves replacement');
unregisterNew();
assert.equal(getActiveCameraCanvas(), null);

Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'Android', maxTouchPoints: 1 } });
assert.equal(await requestCameraPointerLock(element), 'skipped', 'touch input needs no lock');
console.log('Camera pointer lock tests passed');
