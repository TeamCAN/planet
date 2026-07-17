import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { SnowHud } from './SnowHud';

// Mounts SnowHud into a dedicated DOM node appended directly to document.body via a portal,
// so the HUD renders outside the normal React/canvas tree hierarchy.
export function SnowHudManager() {
  const [container, setContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    // Create and attach the portal target on mount, then clean it up on unmount.
    const el = document.createElement('div');
    el.id = 'snow-hud-container';
    document.body.appendChild(el);
    setContainer(el);
    return () => { document.body.removeChild(el); };
  }, []);

  return container ? createPortal(<SnowHud />, container) : null;
}