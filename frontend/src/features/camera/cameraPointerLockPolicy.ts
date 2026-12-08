import { create } from 'zustand';
import { getActiveCameraCanvas, getCameraCanvasRevision } from './activeCameraCanvas';
import { usePlayerDeathStore } from '@/features/player/death/stores/usePlayerDeathStore';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { useProgressionStore } from '@/features/progression/useProgressionStore';
import { progressionBlocksInput } from '@/features/progression/progressionInput';

export const useCameraUiStore = create(() => ({ menuOpen: false, transitioning: false }));

let revision = 0;
usePlayerDeathStore.subscribe((state, previous) => {
  if (state.status !== previous.status) revision++;
});
useLoadingStore.subscribe((state, previous) => {
  if (state.playerSpawnStatus !== previous.playerSpawnStatus
    || state.isTransitionComplete !== previous.isTransitionComplete) revision++;
});
useSceneStore.subscribe((state, previous) => {
  if (state.currentScene !== previous.currentScene) revision++;
});
useProgressionStore.subscribe((state, previous) => {
  if (state.open !== previous.open) revision++;
});
useCameraUiStore.subscribe((state, previous) => {
  if (state.menuOpen !== previous.menuOpen || state.transitioning !== previous.transitioning) revision++;
});

export function canRequestCameraPointerLock(canvas: HTMLCanvasElement, source: 'canvas' | 'resume') {
  const loading = useLoadingStore.getState();
  const scene = useSceneStore.getState().currentScene;
  const ui = useCameraUiStore.getState();
  return getActiveCameraCanvas() === canvas
    && canvas.isConnected
    && document.visibilityState === 'visible'
    && usePlayerDeathStore.getState().status === 'alive'
    && loading.isTransitionComplete
    && loading.playerSpawnStatus !== 'resolving'
    && loading.playerSpawnStatus !== 'failed'
    && (!(scene === 'PLANET' || scene === 'EMBER_PLANET') || loading.playerSpawnStatus === 'ready')
    && !['ENTRY', 'PLANET_SELECT', 'SESSION_SELECT'].includes(scene)
    && !progressionBlocksInput()
    && !ui.transitioning
    && (source === 'resume' || !ui.menuOpen);
}

export function captureCameraPointerLockGuard(canvas: HTMLCanvasElement, source: 'canvas' | 'resume') {
  const capturedRevision = revision;
  const canvasRevision = getCameraCanvasRevision();
  return () => capturedRevision === revision && canvasRevision === getCameraCanvasRevision()
    && canRequestCameraPointerLock(canvas, source);
}
