import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Crosshair } from './Crosshair';
import { PlayerHealthHud } from './PlayerHealthHud';
import { ProgressionHud } from '@/features/progression/ProgressionHud';
import { PositionDisplay } from './PositionDisplay';
import { SnowHud } from './SnowHud';
import { WeaponHud } from './WeaponHud';
import { usePlanetUiModeStore } from '@/features/ui/stores/usePlanetUiModeStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { usePlanetReturnStore } from '@/scenes/stores/usePlanetReturnStore';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { MobileControls } from './MobileControls';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';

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
  const [container] = useState(() => {
    const element = document.createElement('div');
    element.id = 'debug-hud-container';
    return element;
  });
  const currentScene = useSceneStore((state) => state.currentScene);
  const planetUiMode = usePlanetUiModeStore((state) => state.mode);
  const ready = useLoadingStore((state) => state.isTransitionComplete);
  const returning = usePlanetReturnStore((state) => state.phase !== 'idle');

  useEffect(() => {
    document.body.appendChild(container);
    return () => { document.body.removeChild(container); };
  }, [container]);

  const isSnowGameplay = currentScene === 'PLANET' || currentScene === 'GAME';
  const isTpsGameplay = currentScene === 'EMBER_PLANET';
  const showDebug = currentScene !== 'PLANET' || planetUiMode === 'development';

  return ready && !returning ? createPortal(
    <>
      {showDebug && (isSnowGameplay || isTpsGameplay) && <PositionDisplay />}
      {!isMobileBrowser() && (isSnowGameplay || isTpsGameplay) && <MovementControlsHint />}
      {(isSnowGameplay || isTpsGameplay) && <MobileControls />}
      {currentScene === 'GAME' && <SnowHud />}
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
  ) : null;
}
