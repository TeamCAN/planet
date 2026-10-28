import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Crosshair } from './Crosshair';
import { DamageIndicator } from './DamageIndicator';
import { PlayerHealthHud } from './PlayerHealthHud';
import { ProgressionHud } from '@/features/progression/ProgressionHud';
import { PositionDisplay } from './PositionDisplay';
import { SnowHud } from './SnowHud';
import { WeaponHud } from './WeaponHud';
import { ReloadIndicator } from './ReloadIndicator';
import { SniperScopeOverlay } from './SniperScopeOverlay';
import { useDevelopmentMode } from '@/features/ui/hooks/useDevelopmentMode';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { usePlanetReturnStore } from '@/scenes/stores/usePlanetReturnStore';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';
import '@/features/ui/styles/ember-hud.css';

function MovementControlsHint() {
  return (
    <div
      style={{
        position: 'fixed',
        left: 'max(20px, env(safe-area-inset-left))',
        bottom: 'max(22px, env(safe-area-inset-bottom))',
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

function SnowDebugHud({ showPosition }: { showPosition: boolean }) {
  return <>{showPosition && <PositionDisplay />}</>;
}

function EmberHud({ developmentMode }: { developmentMode: boolean }) {
  return (
    <div className="ember-hud">
      {developmentMode && !isMobileBrowser() && <PositionDisplay />}
      {developmentMode && !isMobileBrowser() && <MovementControlsHint />}
      <PlayerHealthHud />
      <ProgressionHud />
      {/* Touch shows ammo and weapon state in the MobileControls slot bar instead. */}
      {!isMobileBrowser() && <WeaponHud />}
      <SniperScopeOverlay />
      <Crosshair />
      <ReloadIndicator />
      <DamageIndicator />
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
  const developmentMode = useDevelopmentMode();
  const ready = useLoadingStore((state) => state.isTransitionComplete);
  const returning = usePlanetReturnStore((state) => state.phase !== 'idle');

  useEffect(() => {
    const host = document.getElementById('root') ?? document.body;
    host.appendChild(container);
    return () => { host.removeChild(container); };
  }, [container]);

  return ready && !returning ? createPortal(
    <>
      {(currentScene === 'PLANET' || currentScene === 'GAME') && (
        <SnowDebugHud showPosition={developmentMode} />
      )}
      {currentScene === 'GAME' && <SnowHud />}
      {currentScene === 'EMBER_PLANET' && <EmberHud developmentMode={developmentMode} />}
    </>,
    container,
  ) : null;
}
