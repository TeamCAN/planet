import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { SnowHud } from './SnowHud';
import { PositionDisplay } from './PositionDisplay';
import { WeaponHud } from './WeaponHud';
import { Crosshair } from './Crosshair';
import { PlayerHealthHud } from './PlayerHealthHud';
import { useSceneStore } from '@/scenes/stores/useSceneStore';

export function DebugHudManager() {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const currentScene = useSceneStore(state => state.currentScene);

  useEffect(() => {
    const el = document.createElement('div');
    el.id = 'debug-hud-container';
    document.body.appendChild(el);
    setContainer(el);
    return () => { document.body.removeChild(el); };
  }, []);

  if (!container) return null;

  const isSnowGameplay = currentScene === 'PLANET' || currentScene === 'GAME';
  const isEmberGameplay = currentScene === 'EMBER_PLANET';

  return createPortal(
    <>
      {(isSnowGameplay || isEmberGameplay) && <PositionDisplay />}
      {isSnowGameplay && <SnowHud />}
      {isEmberGameplay && (
        <>
          <PlayerHealthHud />
          <WeaponHud />
          <Crosshair />
        </>
      )}
    </>,
    container,
  );
}
