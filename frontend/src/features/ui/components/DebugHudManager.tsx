import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import { SnowHud } from './SnowHud';
import { PositionDisplay } from './PositionDisplay';
import { WeaponHud } from './WeaponHud';
import { Crosshair } from './Crosshair';
import { PlayerHealthHud } from './PlayerHealthHud';
import { ProgressionHud } from '@/features/progression/ProgressionHud';
import { useSceneStore } from '@/scenes/stores/useSceneStore';

function MovementControlsHint() {
  return (
    <div
      style={{
        position: 'fixed',
        left: 20,
        bottom: 22,
        display: 'flex',
        gap: 8,
        alignItems: 'center',
        padding: '7px 9px',
        borderRadius: 6,
        border: '1px solid rgba(255, 255, 255, 0.12)',
        background: 'rgba(5, 5, 15, 0.62)',
        color: '#e8edf5',
        fontFamily: "'Space Grotesk', system-ui, sans-serif",
        fontSize: 11,
        pointerEvents: 'none',
        zIndex: 1000,
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
      }}
    >
      <span style={{ color: '#9fb2c8' }}>Z</span>
      <span>Prone</span>
      <span style={{ color: '#9fb2c8' }}>G</span>
      <span>Grenade</span>
    </div>
  );
}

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
  const isTpsGameplay = currentScene === 'EMBER_PLANET';

  return createPortal(
    <>
      {(isSnowGameplay || isTpsGameplay) && <PositionDisplay />}
      {(isSnowGameplay || isTpsGameplay) && <MovementControlsHint />}
      {isSnowGameplay && <SnowHud />}
      {isTpsGameplay && (
        <>
          <PlayerHealthHud />
          <ProgressionHud />
          <WeaponHud />
          <Crosshair />
        </>
      )}
    </>,
    container,
  );
}
