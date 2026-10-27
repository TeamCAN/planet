import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import PlanetReturnOverlay from '../scenes/PlanetReturnOverlay';
import { coverPlanetReturn, usePlanetReturnStore } from '../scenes/stores/usePlanetReturnStore';
import { useEntryUiStore } from '../scenes/stores/useEntryUiStore';
import { useSceneStore } from '../scenes/stores/useSceneStore';

const frames = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
const until = async (check: () => boolean) => {
  const started = performance.now();
  while (!check()) {
    if (performance.now() - started > 5000) throw new Error('Return overlay animation timed out');
    await frames();
  }
};
export async function testPlanetReturnBrowser() {
  const previousScene = useSceneStore.getState().currentScene;
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  useSceneStore.getState().setCurrentScene('PLANET_SELECT');
  useEntryUiStore.getState().resetResources();
  usePlanetReturnStore.setState({ phase: 'idle' });
  root.render(createElement(PlanetReturnOverlay));
  await frames();
  try {
    const covered = coverPlanetReturn();
    await covered;
    if (usePlanetReturnStore.getState().phase !== 'covered') throw new Error('Cover animation did not finish');
    await frames();
    if (usePlanetReturnStore.getState().phase !== 'covered') throw new Error('Unprepared preview must stay covered');
    // Selection prepares a preview, not a landing player. resourcesReady intentionally stays false.
    useEntryUiStore.getState().setPreviewReady(true);
    await until(() => usePlanetReturnStore.getState().phase === 'idle');
    if (useEntryUiStore.getState().resourcesReady) throw new Error('Test must not bypass the return with gameplay readiness');
    const cancelled = coverPlanetReturn();
    usePlanetReturnStore.setState({ phase: 'idle' });
    let rejected = false;
    try { await cancelled; } catch { rejected = true; }
    if (!rejected) throw new Error('Cancelled return must reject');
    return { passed: ['native cover animation', 'unprepared preview remains covered', 'preview readiness reveals without landing resources', 'native reveal releases input', 'cancelled return rejects'] };
  } finally {
    root.unmount(); host.remove(); usePlanetReturnStore.setState({ phase: 'idle' });
    useEntryUiStore.getState().resetResources(); useSceneStore.getState().setCurrentScene(previousScene);
  }
}
