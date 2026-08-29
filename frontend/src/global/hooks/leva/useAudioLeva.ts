import { useEffect } from "react";
import { useControls } from "leva";
import { useSettingsStore } from "@/features/accounts/settings/stores/useSettingsStore";

// Runtime audio mixer. Changes are reflected in sounds that are already playing.
export function useAudioLeva() {
  const initial = useSettingsStore.getState().settings.audio;
  const { masterVolume, sfxVolume, musicVolume } = useControls("Audio", {
    masterVolume: { value: initial.masterVolume, min: 0, max: 1, step: 0.01 },
    sfxVolume: { value: initial.sfxVolume, min: 0, max: 1, step: 0.01 },
    musicVolume: { value: initial.musicVolume, min: 0, max: 1, step: 0.01 },
  }, { collapsed: true });

  useEffect(() => {
    const store = useSettingsStore.getState();
    store.updateSettings({
      audio: { masterVolume, sfxVolume, musicVolume },
    });
  }, [masterVolume, musicVolume, sfxVolume]);
}
