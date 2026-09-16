import { useEffect } from 'react';
import { useControls } from 'leva';
import { useSettingsStore } from '@/features/accounts/settings/stores/useSettingsStore';
import type { AudioSettings } from '@/features/accounts/settings/types';

export function useAudioLeva() {
  const [, set] = useControls('Audio', () => {
    const initial = useSettingsStore.getState().settings.audio;
    const input = (key: keyof AudioSettings) => ({
      value: initial[key], min: 0, max: 1, step: 0.01,
      onChange: (value: number, _path: string, context: { fromPanel: boolean }) => {
        if (context.fromPanel) useSettingsStore.getState().updateSettings({ audio: { [key]: value } });
      },
    });
    return { masterVolume: input('masterVolume'), sfxVolume: input('sfxVolume'), musicVolume: input('musicVolume') };
  }, { collapsed: true });
  useEffect(() => {
    set(useSettingsStore.getState().settings.audio);
    return useSettingsStore.subscribe((state, previous) => {
      if (state.settings.audio !== previous.settings.audio) set(state.settings.audio);
    });
  }, [set]);
}
