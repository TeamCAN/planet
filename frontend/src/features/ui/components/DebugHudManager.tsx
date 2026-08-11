import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { SnowHud } from './SnowHud';
import { PositionDisplay } from './PositionDisplay';

export function DebugHudManager() {
  const [container, setContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const el = document.createElement('div');
    el.id = 'debug-hud-container';
    document.body.appendChild(el);
    setContainer(el);
    return () => { document.body.removeChild(el); };
  }, []);

  return container ? createPortal(
    <>
      <PositionDisplay />
      <SnowHud />
    </>,
    container,
  ) : null;
}
