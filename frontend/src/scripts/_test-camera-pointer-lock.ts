import assert from 'node:assert/strict';
import { requestCameraPointerLock } from '../features/camera/requestCameraPointerLock';
import { bindCameraPointerLock } from '../features/camera/bindCameraPointerLock';
import { getActiveCameraCanvas, registerCameraCanvas } from '../features/camera/activeCameraCanvas';
import { useCameraUiStore } from '../features/camera/cameraPointerLockPolicy';
import { useLoadingStore } from '../features/ui/stores/useLoadingStore';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import { usePlayerDeathStore } from '../features/player/death/stores/usePlayerDeathStore';
import { useProgressionStore } from '../features/progression/useProgressionStore';

let exits = 0;
const doc = Object.assign(new EventTarget(), {
  pointerLockElement: null as object | null,
  visibilityState: 'visible',
  exitPointerLock() { exits++; doc.pointerLockElement = null; },
});
Object.defineProperty(globalThis, 'document', { configurable: true, value: doc });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: '', maxTouchPoints: 0 } });
const canvas = Object.assign(new EventTarget(), { isConnected: true, requestPointerLock: (_options?: object): Promise<void> | void => {} });
const element = canvas as HTMLCanvasElement;
useLoadingStore.setState({ isTransitionComplete: true, playerSpawnStatus: 'ready' });
useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
registerCameraCanvas(element);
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

registerCameraCanvas(element);
for (const [block, restore] of [
  [() => usePlayerDeathStore.setState({ status: 'dead' }), () => usePlayerDeathStore.setState({ status: 'alive' })],
  [() => useLoadingStore.setState({ playerSpawnStatus: 'resolving' }), () => useLoadingStore.setState({ playerSpawnStatus: 'ready' })],
  [() => useLoadingStore.setState({ playerSpawnStatus: 'failed' }), () => useLoadingStore.setState({ playerSpawnStatus: 'ready' })],
  [() => useLoadingStore.setState({ isTransitionComplete: false }), () => useLoadingStore.setState({ isTransitionComplete: true })],
  [() => useSceneStore.setState({ currentScene: 'ENTRY' }), () => useSceneStore.setState({ currentScene: 'EMBER_PLANET' })],
  [() => useProgressionStore.setState({ open: true }), () => useProgressionStore.setState({ open: false })],
  [() => useCameraUiStore.setState({ menuOpen: true }), () => useCameraUiStore.setState({ menuOpen: false })],
  [() => useCameraUiStore.setState({ transitioning: true }), () => useCameraUiStore.setState({ transitioning: false })],
] as const) {
  calls = 0;
  block();
  assert.equal(await requestCameraPointerLock(element), 'failed', 'blocked state never requests lock');
  assert.equal(calls, 0);
  restore();
  canvas.requestPointerLock = () => {
    calls++;
    block();
    restore(); // Returning to alive/ready must not revive the original request.
    doc.pointerLockElement = canvas;
    return Promise.resolve();
  };
  const previousExits = exits;
  assert.equal(await requestCameraPointerLock(element), 'failed', 'transient state change cancels acquisition');
  assert.equal(exits, previousExits + 1);
  assert.equal(calls, 1, 'cancelled acquisition does not fall back');
}

useCameraUiStore.setState({ menuOpen: true });
canvas.requestPointerLock = () => { doc.pointerLockElement = canvas; return Promise.resolve(); };
assert.equal(await requestCameraPointerLock(element, 'resume'), 'locked', 'explicit resume can request through menu');
doc.pointerLockElement = null;
useCameraUiStore.setState({ menuOpen: false });

canvas.requestPointerLock = () => {
  const unregister = registerCameraCanvas(element);
  unregister();
  registerCameraCanvas(element);
  doc.pointerLockElement = canvas;
  return Promise.resolve();
};
assert.equal(await requestCameraPointerLock(element), 'failed', 'same Canvas re-registration cancels pending request');

canvas.requestPointerLock = () => Promise.reject(new Error('denied'));
assert.equal(await requestCameraPointerLock(element), 'failed');
const previousExits = exits;
doc.pointerLockElement = canvas;
doc.dispatchEvent(new Event('pointerlockchange'));
assert.equal(exits, previousExits + 1, 'late acquisition after failure is released');
assert.equal(doc.pointerLockElement, null);

let completeRequest!: () => void;
canvas.requestPointerLock = () => new Promise<void>(resolve => { completeRequest = resolve; });
const pendingRequest = requestCameraPointerLock(element);
assert.equal(await requestCameraPointerLock(element), 'failed', 'concurrent Canvas click is ignored');
usePlayerDeathStore.setState({ status: 'dead' });
usePlayerDeathStore.setState({ status: 'alive' });
const beforeEventExits = exits;
doc.pointerLockElement = canvas;
doc.dispatchEvent(new Event('pointerlockchange'));
completeRequest();
assert.equal(await pendingRequest, 'failed', 'invalid legacy/event acquisition is rejected');
assert.equal(exits, beforeEventExits + 1);
assert.equal(doc.pointerLockElement, null);

// A permanently pending browser request times out; a later event still cannot keep the cursor.
canvas.requestPointerLock = () => new Promise<void>(() => {});
assert.equal(await requestCameraPointerLock(element), 'failed', 'missing browser completion times out');
const beforeTimeoutExits = exits;
doc.pointerLockElement = canvas;
doc.dispatchEvent(new Event('pointerlockchange'));
assert.equal(exits, beforeTimeoutExits + 1, 'late acquisition after timeout is released');

// Windowed gameplay must acquire on press, without waiting for mouseup/click.
doc.pointerLockElement = null;
calls = 0;
canvas.requestPointerLock = () => {
  calls++;
  doc.pointerLockElement = canvas;
  return Promise.resolve();
};
const unbind = bindCameraPointerLock(element);
const press = (pointerType: string, button: number) => {
  canvas.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType, button }));
};
press('touch', 0); press('pen', 0); press('mouse', 1);
assert.equal(calls, 0, 'touch, pen and middle button do not acquire');
press('mouse', 0);
assert.equal(doc.pointerLockElement, canvas, 'left press requests lock before release');
await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(calls, 1);
doc.pointerLockElement = null;
press('mouse', 2);
assert.equal(doc.pointerLockElement, canvas, 'right press also acquires for aiming');
await new Promise(resolve => setTimeout(resolve, 0));
const contextMenu = new Event('contextmenu', { cancelable: true });
canvas.dispatchEvent(contextMenu);
assert.equal(contextMenu.defaultPrevented, true, 'game canvas suppresses native right-click menu');
useCameraUiStore.setState({ menuOpen: true });
doc.pointerLockElement = null;
press('mouse', 0);
assert.equal(doc.pointerLockElement, null, 'menu prevents recapture');
const menuContext = new Event('contextmenu', { cancelable: true });
canvas.dispatchEvent(menuContext);
assert.equal(menuContext.defaultPrevented, false, 'menu keeps ordinary pointer behavior');
useCameraUiStore.setState({ menuOpen: false });
unbind();
const beforeUnbound = calls;
press('mouse', 0);
assert.equal(calls, beforeUnbound, 'cleanup removes acquisition listeners');

Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'Android', maxTouchPoints: 1 } });
assert.equal(await requestCameraPointerLock(element), 'skipped', 'touch input needs no lock');
console.log('Camera pointer lock tests passed');
