import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { PositionDisplay } from './PositionDisplay';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { usePlanetUiModeStore } from '@/features/ui/stores/usePlanetUiModeStore';
import { WeaponHud } from './WeaponHud';
import { Crosshair } from './Crosshair';
import { PlayerHealthHud } from './PlayerHealthHud';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';

export function DebugHudManager() {
  const [container] = useState(() => {
    const element = document.createElement('div');
    element.id = 'debug-hud-container';
    return element;
  });
  const currentScene = useSceneStore((state) => state.currentScene);
  const planetUiMode = usePlanetUiModeStore((state) => state.mode);
  const visible = currentScene !== 'PLANET' || planetUiMode === 'development';
  const ready = useLoadingStore((state) => state.isTransitionComplete);

  useEffect(() => {
    document.body.appendChild(container);
    return () => { document.body.removeChild(container); };
  }, [container]);

  return ready ? createPortal(
    <>
      {visible && <PositionDisplay />}
      {currentScene === 'EMBER_PLANET' && <><WeaponHud /><Crosshair /><PlayerHealthHud /></>}
    </>,
    container,
  ) : null;
}
