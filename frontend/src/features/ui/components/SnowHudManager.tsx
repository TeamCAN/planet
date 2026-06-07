import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { SnowHud } from './SnowHud';

export function SnowHudManager() {
  const [container, setContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const el = document.createElement('div');
    el.id = 'snow-hud-container';
    document.body.appendChild(el);
    setContainer(el);
    return () => { document.body.removeChild(el); };
  }, []);

  return container ? createPortal(<SnowHud />, container) : null;
}