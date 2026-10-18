import { useEntryUiStore } from '../stores/useEntryUiStore';

export function waitForLandingResources(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(new Error('Landing preparation cancelled'));
  if (useEntryUiStore.getState().resourcesReady) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => { unsubscribe(); signal.removeEventListener('abort', abort); };
    const abort = () => { cleanup(); reject(new Error('Landing preparation cancelled')); };
    const unsubscribe = useEntryUiStore.subscribe((state) => {
      if (!state.resourcesReady) return;
      cleanup();
      resolve();
    });
    signal.addEventListener('abort', abort, { once: true });
  });
}
