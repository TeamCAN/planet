import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { PositionDisplay } from './PositionDisplay';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { usePlanetUiModeStore } from '@/features/ui/stores/usePlanetUiModeStore';

export function DebugHudManager() {
  const [container] = useState(() => {
    const element = document.createElement('div');
    element.id = 'debug-hud-container';
    return element;
  });
  const currentScene = useSceneStore((state) => state.currentScene);
  const planetUiMode = usePlanetUiModeStore((state) => state.mode);
  const visible = currentScene !== 'PLANET' || planetUiMode === 'development';

  useEffect(() => {
    document.body.appendChild(container);
    return () => { document.body.removeChild(container); };
  }, [container]);

  return visible ? createPortal(
    <PositionDisplay />,
    container,
  ) : null;
}
