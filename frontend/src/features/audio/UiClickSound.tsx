import { useEffect } from 'react';
import { useSettingsStore } from '@/features/accounts/settings/stores/useSettingsStore';
import { soundCatalog } from './soundCatalog';

const CLICK_TARGET = 'button, a[href], [role="button"], input[type="button"], input[type="submit"], input[type="reset"], input[type="checkbox"], input[type="radio"]';

export function UiClickSound() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const control = target.closest<HTMLElement>(CLICK_TARGET);
      if (!control || control.matches(':disabled, [aria-disabled="true"]')) return;

      const { masterVolume, sfxVolume } = useSettingsStore.getState().settings.audio;
      const volume = Math.min(1, masterVolume * sfxVolume * 0.6);
      if (volume <= 0) return;

      const audio = new Audio(soundCatalog.uiClick.url);
      audio.volume = volume;
      void audio.play().catch(() => {});
    };

    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  return null;
}
