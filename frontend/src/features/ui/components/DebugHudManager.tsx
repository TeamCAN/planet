import { createPortal } from 'react-dom';
import { SnowHud } from './SnowHud';
import { PositionDisplay } from './PositionDisplay';

export function DebugHudManager() {
  return createPortal(
    <div id="debug-hud-container">
      <PositionDisplay />
      <SnowHud />
    </div>,
    document.body,
  );
}
