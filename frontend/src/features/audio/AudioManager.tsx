import { useEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { sound } from "@/features/audio/sound";
import { useSettingsStore } from "@/features/accounts/settings/stores/useSettingsStore";

// Canvas마다 하나만 배치한다. 현재 기본 카메라가 바뀌면 listener도 함께 옮겨진다.
export function AudioManager() {
  const camera = useThree((state) => state.camera);
  const listener = useMemo(() => new THREE.AudioListener(), []);
  const audioSettings = useSettingsStore((state) => state.settings.audio);

  useEffect(() => {
    camera.add(listener);
    sound.setListener(listener);
    const unlock = () => void listener.context.resume().catch((error: unknown) => {
      console.warn('[sound] 오디오 시작 실패', error);
    });
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      sound.stopAll();
      sound.setListener(null);
      camera.remove(listener);
    };
  }, [camera, listener]);

  useEffect(() => {
    sound.setVolumes(audioSettings.masterVolume, audioSettings.sfxVolume, audioSettings.musicVolume);
  }, [audioSettings]);

  return null;
}
