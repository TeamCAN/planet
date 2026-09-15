import { useEffect } from 'react';
import { usePlanetReturnStore } from './stores/usePlanetReturnStore';
import { useSceneStore } from './stores/useSceneStore';
import { useEntryUiStore } from './stores/useEntryUiStore';
import '@/features/ui/styles/planet-return-overlay.css';

export default function PlanetReturnOverlay() {
  const phase = usePlanetReturnStore(state => state.phase);
  const scene = useSceneStore(state => state.currentScene);
  const ready = useEntryUiStore(state => state.resourcesReady);
  useEffect(() => {
    if (phase !== 'covered' || scene !== 'PLANET_SELECT' || !ready) return;
    // Give the prepared selection scene a painted frame before revealing it.
    let secondFrame = 0;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => usePlanetReturnStore.setState({ phase: 'revealing' }));
    });
    return () => { cancelAnimationFrame(firstFrame); cancelAnimationFrame(secondFrame); };
  }, [phase, scene, ready]);
  if (phase === 'idle') return null;
  return <div
    className={`planet-return-overlay planet-return-overlay--${phase}`}
    aria-hidden="true"
    onAnimationEnd={event => {
      if (event.target !== event.currentTarget) return;
      if (phase === 'covering') usePlanetReturnStore.setState({ phase: 'covered' });
      if (phase === 'revealing') usePlanetReturnStore.setState({ phase: 'idle' });
    }}
  />;
}
