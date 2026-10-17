import { useEntryUiStore } from '../stores/useEntryUiStore';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';

export function waitForLandingResources(signal: AbortSignal, timeoutMs = 60000): Promise<void> {
  if (signal.aborted) return Promise.reject(new Error('Landing preparation cancelled'));
  const ready =   () => useEntryUiStore.getState().resourcesReady
    && useSpawnStore.getState().landingCamera !== null;
  if (ready()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('Landing preparation timed out'));
    }, timeoutMs);
    const cleanup = () => {
      clearTimeout(timeout);
      unsubscribeEntry();
      unsubscribeSpawn();
      signal.removeEventListener('abort', abort);
    };
    const abort = () => { cleanup(); reject(new Error('Landing preparation cancelled')); };
    const check = () => {
      if (!ready()) return;
      cleanup();
      resolve();
    };
    const unsubscribeEntry = useEntryUiStore.subscribe(check);
    const unsubscribeSpawn = useSpawnStore.subscribe(check);
    signal.addEventListener('abort', abort, { once: true });
    check();
  });
}
