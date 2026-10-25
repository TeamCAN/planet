import { keyboardControlMap } from '@/global/constants';
import { emptyMovement } from '@/features/progression/progressionInput';
import { useProgressionStore } from '@/features/progression/useProgressionStore';
import { usePlayerDeathStore } from './death/stores/usePlayerDeathStore';
import { useTouchInputStore } from './stores/useTouchInputStore';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';
import { canRequestCameraPointerLock, useCameraUiStore } from '@/features/camera/cameraPointerLockPolicy';
import { getActiveCameraCanvas, subscribeCameraCanvas } from '@/features/camera/activeCameraCanvas';
import { clearCameraMouseDelta } from '@/features/camera/cameraInputBuffer';

type Movement = typeof emptyMovement;

export function canCaptureMovementInput() {
  const canvas = getActiveCameraCanvas();
  const editable = document.activeElement?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
  return !!canvas && !editable && document.hasFocus()
    && canRequestCameraPointerLock(canvas, 'canvas')
    && (isMobileBrowser() || document.pointerLockElement === canvas);
}

// Own accepted physical key presses so a missed keyup cannot revive stale drei state.
export function listenToMovementInput(onChange: (movement: Movement) => void, includeTouch = false) {
  const pressed = new Set<string>();
  let focused = document.hasFocus();
  const release = () => {
    pressed.clear();
    clearCameraMouseDelta();
    if (includeTouch && Object.keys(emptyMovement).some(key => useTouchInputStore.getState()[key as keyof Movement])) {
      useTouchInputStore.getState().reset();
    }
    onChange({ ...emptyMovement });
  };
  const push = () => {
    if (!focused || !canCaptureMovementInput()) {
      release();
      return;
    }
    const touch = useTouchInputStore.getState();
    onChange(Object.fromEntries(keyboardControlMap.map(({ name, keys }) => [
      name, keys.some(key => pressed.has(key)) || (includeTouch && touch[name]),
    ])) as Movement);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!focused || !canCaptureMovementInput()) { release(); return; }
    if (event.repeat || event.defaultPrevented) return;
    if (!keyboardControlMap.some(({ keys }) => keys.includes(event.code))) return;
    pressed.add(event.code);
    push();
  };
  const onKeyUp = (event: KeyboardEvent) => {
    if (pressed.delete(event.code)) push();
  };
  const onBlur = () => { focused = false; release(); };
  const onFocus = () => { focused = true; };
  const onFocusIn = () => { if (!canCaptureMovementInput()) release(); };
  const onVisibilityChange = () => { if (document.visibilityState !== 'visible') release(); };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', onBlur);
  window.addEventListener('focus', onFocus);
  document.addEventListener('focusin', onFocusIn);
  document.addEventListener('visibilitychange', onVisibilityChange);
  document.addEventListener('pointerlockchange', release);
  const unsubscribes = [
    subscribeCameraCanvas(release),
    useTouchInputStore.subscribe(() => { if (includeTouch) push(); }),
    usePlayerDeathStore.subscribe((state, previous) => { if (state.status !== previous.status) release(); }),
    useLoadingStore.subscribe((state, previous) => {
      if (state.playerSpawnStatus !== previous.playerSpawnStatus
        || state.isTransitionComplete !== previous.isTransitionComplete) release();
    }),
    useSceneStore.subscribe((state, previous) => { if (state.currentScene !== previous.currentScene) release(); }),
    useProgressionStore.subscribe((state, previous) => { if (state.open !== previous.open) release(); }),
    useCameraUiStore.subscribe((state, previous) => {
      if (state.menuOpen !== previous.menuOpen || state.transitioning !== previous.transitioning) release();
    }),
  ];
  release();
  return () => {
    unsubscribes.forEach(unsubscribe => unsubscribe());
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('focusin', onFocusIn);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    document.removeEventListener('pointerlockchange', release);
    release();
  };
}
