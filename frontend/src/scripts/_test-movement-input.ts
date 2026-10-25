import assert from 'node:assert/strict';
import { listenToMovementInput } from '../features/player/movementInput';
import { useCharacterInputStore } from '../features/player/stores/useCharacterInputStore';
import { useTouchInputStore } from '../features/player/stores/useTouchInputStore';
import { usePlayerDeathStore } from '../features/player/death/stores/usePlayerDeathStore';
import { useLoadingStore } from '../features/ui/stores/useLoadingStore';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import { useProgressionStore } from '../features/progression/useProgressionStore';
import { useCameraUiStore } from '../features/camera/cameraPointerLockPolicy';
import { registerCameraCanvas } from '../features/camera/activeCameraCanvas';
import { addCameraMouseDelta, consumeCameraMouseDelta } from '../features/camera/cameraInputBuffer';

const canvas = { isConnected: true } as HTMLCanvasElement;
let editable = false;
const doc = Object.assign(new EventTarget(), {
  pointerLockElement: canvas as HTMLCanvasElement | null,
  visibilityState: 'visible',
  hasFocus: () => true,
  activeElement: { closest: () => editable ? {} : null },
});
const win = new EventTarget();
Object.defineProperty(globalThis, 'document', { configurable: true, value: doc });
Object.defineProperty(globalThis, 'window', { configurable: true, value: win });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: '', maxTouchPoints: 0 } });
useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
useLoadingStore.setState({ isTransitionComplete: true, playerSpawnStatus: 'ready' });
registerCameraCanvas(canvas);
let changes = 0;
const stop = listenToMovementInput(movement => {
  changes++;
  useCharacterInputStore.getState().setInputs(movement);
}, true);
let debugForward = false;
const stopDebug = listenToMovementInput(movement => { debugForward = movement.forward; });
const key = (type: string, code: string, repeat = false) => {
  win.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, repeat }));
};
const forward = () => useCharacterInputStore.getState().forward;
key('keydown', 'KeyW');
assert.equal(forward(), true);
assert.equal(debugForward, true);
key('keydown', 'ShiftLeft'); key('keydown', 'ShiftRight'); key('keyup', 'ShiftLeft');
assert.equal(useCharacterInputStore.getState().boost, true, 'other Shift remains held');
key('keyup', 'ShiftRight');
assert.equal(useCharacterInputStore.getState().boost, false);

for (const [block, restore] of [
  [() => win.dispatchEvent(new Event('blur')), () => win.dispatchEvent(new Event('focus'))],
  [() => { doc.visibilityState = 'hidden'; doc.dispatchEvent(new Event('visibilitychange')); }, () => { doc.visibilityState = 'visible'; doc.dispatchEvent(new Event('visibilitychange')); }],
  [() => { doc.pointerLockElement = null; doc.dispatchEvent(new Event('pointerlockchange')); }, () => { doc.pointerLockElement = canvas; doc.dispatchEvent(new Event('pointerlockchange')); }],
  [() => { editable = true; doc.dispatchEvent(new Event('focusin')); }, () => { editable = false; doc.dispatchEvent(new Event('focusin')); }],
  [() => useCameraUiStore.setState({ menuOpen: true }), () => useCameraUiStore.setState({ menuOpen: false })],
  [() => useCameraUiStore.setState({ transitioning: true }), () => useCameraUiStore.setState({ transitioning: false })],
  [() => usePlayerDeathStore.setState({ status: 'dead' }), () => usePlayerDeathStore.setState({ status: 'alive' })],
  [() => useLoadingStore.setState({ playerSpawnStatus: 'resolving' }), () => useLoadingStore.setState({ playerSpawnStatus: 'ready' })],
  [() => useLoadingStore.setState({ playerSpawnStatus: 'failed' }), () => useLoadingStore.setState({ playerSpawnStatus: 'ready' })],
  [() => useLoadingStore.setState({ isTransitionComplete: false }), () => useLoadingStore.setState({ isTransitionComplete: true })],
  [() => useSceneStore.setState({ currentScene: 'ENTRY' }), () => useSceneStore.setState({ currentScene: 'EMBER_PLANET' })],
  [() => useProgressionStore.setState({ open: true }), () => useProgressionStore.setState({ open: false })],
] as const) {
  key('keydown', 'KeyW');
  addCameraMouseDelta(12, 8);
  block();
  assert.equal(forward(), false, 'held movement released immediately');
  assert.equal(debugForward, false, 'debug movement also released');
  assert.deepEqual(consumeCameraMouseDelta(), { dx: 0, dy: 0 });
  key('keydown', 'KeyW');
  assert.equal(forward(), false, 'blocked UI ignores movement');
  restore(); // No keyup was delivered while blocked.
  assert.equal(forward(), false, 'resume does not replay held movement');
  key('keydown', 'KeyW', true);
  key('keydown', 'KeyD');
  assert.equal(forward(), false, 'repeat/unrelated key cannot restore stale W');
  key('keyup', 'KeyD');
  key('keydown', 'KeyW');
  assert.equal(forward(), true, 'fresh movement works after resume');
}

registerCameraCanvas(canvas);
assert.equal(forward(), false, 'camera switch clears held movement');
editable = true;
key('keydown', 'KeyW'); key('keydown', 'Space');
assert.equal(forward(), false, 'editable focus blocks movement without focusin dependency');
assert.equal(useCharacterInputStore.getState().up, false);
editable = false;

Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'Android', maxTouchPoints: 1 } });
doc.pointerLockElement = null;
useTouchInputStore.getState().setMovement({ forward: true });
assert.equal(forward(), true, 'mobile movement does not require pointer lock');
assert.equal(debugForward, false, 'touch is not forwarded to debug keyboard listener');
useCameraUiStore.setState({ menuOpen: true });
assert.equal(forward(), false);
assert.equal(useTouchInputStore.getState().forward, false, 'menu also clears touch state');
useCameraUiStore.setState({ menuOpen: false });
assert.equal(forward(), false, 'closing menu does not restore stale touch');
useTouchInputStore.getState().setMovement({ forward: true });
assert.equal(forward(), true);

stop(); stopDebug();
assert.equal(forward(), false, 'cleanup releases output');
const changesAfterCleanup = changes;
key('keydown', 'KeyW');
useTouchInputStore.getState().setMovement({ forward: true });
useCameraUiStore.setState({ menuOpen: true });
assert.equal(changes, changesAfterCleanup, 'cleanup removes listeners and store subscriptions');
console.log('Movement input ownership and release tests passed');
