import { create } from 'zustand';

type ReturnPhase = 'idle' | 'covering' | 'covered' | 'revealing';
export const usePlanetReturnStore = create<{ phase: ReturnPhase }>(() => ({ phase: 'idle' }));

/** Scene changes wait for the covering animation to finish on screen. */
export function coverPlanetReturn(): Promise<void> {
  return new Promise((resolve, reject) => {
    const unsubscribe = usePlanetReturnStore.subscribe(({ phase }) => {
      if (phase === 'covered') { unsubscribe(); resolve(); }
      else if (phase === 'idle') { unsubscribe(); reject(new Error('Planet return cancelled')); }
    });
    usePlanetReturnStore.setState({ phase: 'covering' });
  });
}
