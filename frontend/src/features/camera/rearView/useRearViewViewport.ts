import { useEffect, useState } from 'react';
import type { RearViewInsets } from './rearViewLayout';

function viewport() {
  return { width: typeof window === 'undefined' ? 1920 : window.innerWidth,
    height: typeof window === 'undefined' ? 1080 : window.innerHeight,
    insets: { top: 0, right: 0, bottom: 0, left: 0 } as RearViewInsets };
}

/** Read CSS safe-area values only on viewport changes, rather than during rendering. */
export function useRearViewViewport() {
  const [value, setValue] = useState(viewport);
  useEffect(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;width:0;height:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.append(probe);
    const measure = () => {
      const style = getComputedStyle(probe);
      const insets = { top: parseFloat(style.paddingTop) || 0, right: parseFloat(style.paddingRight) || 0,
        bottom: parseFloat(style.paddingBottom) || 0, left: parseFloat(style.paddingLeft) || 0 };
      setValue({ width: window.innerWidth, height: window.innerHeight, insets });
    };
    measure();
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      probe.remove();
    };
  }, []);
  return value;
}
