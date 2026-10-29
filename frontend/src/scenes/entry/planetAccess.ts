import { useNetworkStore } from '@/features/network/stores/useNetworkStore';

function waitForNetwork(ready: () => boolean, signal: AbortSignal, timeoutMs: number): Promise<void> {
  if (signal.aborted) return Promise.reject(new Error('Planet entry cancelled'));
  if (ready()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => { clearTimeout(timeout); unsubscribe(); signal.removeEventListener('abort', abort); };
    const abort = () => { cleanup(); reject(new Error('Planet entry cancelled')); };
    const check = () => { if (ready()) { cleanup(); resolve(); } };
    const unsubscribe = useNetworkStore.subscribe(check);
    const timeout = setTimeout(() => { cleanup(); reject(new Error('Session connection timed out')); }, timeoutMs);
    signal.addEventListener('abort', abort, { once: true });
    check();
  });
}

// The selector must join the chosen planet before it can plan the landing and change scenes.
export async function preparePlanetAccess(planet: string, signal: AbortSignal, timeoutMs = 20000): Promise<void> {
  await waitForNetwork(() => {
    const network = useNetworkStore.getState();
    return network.connectionCheckComplete && network.connectionState !== 'connecting';
  }, signal, timeoutMs);
  if (signal.aborted) throw new Error('Planet entry cancelled');
  const network = useNetworkStore.getState();
  if (network.connectionState === 'disconnected') return;
  if (!network.roomId || network.roomPlanet !== planet) {
    if (!network.requestPlanetSession) throw new Error('Session entry is unavailable');
    const cancel = () => { void useNetworkStore.getState().disconnectAll?.(); };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      await network.requestPlanetSession(planet);
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  }
  await waitForNetwork(() => {
    const current = useNetworkStore.getState();
    return current.connectionState === 'disconnected'
      || (current.connectionState === 'connected' && current.roomPlanet === planet
        && Boolean(current.roomId) && current.initialSyncRoomId === current.roomId);
  }, signal, timeoutMs);
}
