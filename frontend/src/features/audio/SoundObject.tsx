import { useEffect, useMemo } from "react";
import type { ThreeElements } from "@react-three/fiber";
import * as THREE from "three";
import { sound } from "@/features/audio/sound";
import { soundCatalog, type SoundName } from "@/features/audio/soundCatalog";
import { useSettingsStore } from "@/features/accounts/settings/stores/useSettingsStore";

interface SoundObjectProps extends Omit<ThreeElements["group"], "ref"> {
  soundName: SoundName;
  volume?: number;
  loop?: boolean;
  autoplay?: boolean;
  refDistance?: number;
  maxDistance?: number;
  rolloffFactor?: number;
}

// 위치를 가진 3D 음원. 움직이는 오브젝트의 child로 넣으면 소리도 함께 이동한다.
export function SoundObject({
  soundName, volume = 1, loop = true, autoplay = true,
  refDistance = 4, maxDistance = 80, rolloffFactor = 1, ...groupProps
}: SoundObjectProps) {
  const holder = useMemo(() => new THREE.Group(), []);
  const entry = soundCatalog[soundName];
  const audioSettings = useSettingsStore((state) => state.settings.audio);

  useEffect(() => {
    const listener = sound.getListener();
    if (!listener) return;
    const audio = new THREE.PositionalAudio(listener);
    holder.add(audio);
    let cancelled = false;
    void sound.load(entry.url).then((buffer) => {
      if (cancelled) return;
      audio.setBuffer(buffer);
      audio.setLoop(loop);
      const categoryVolume = entry.category === "sfx" ? audioSettings.sfxVolume : audioSettings.musicVolume;
      audio.setVolume(volume * audioSettings.masterVolume * categoryVolume);
      audio.setRefDistance(refDistance);
      audio.setMaxDistance(maxDistance);
      audio.setRolloffFactor(rolloffFactor);
      if (autoplay) audio.play();
    }).catch((error: unknown) => console.warn(`[sound] '${soundName}' 로드 실패`, error));
    return () => {
      cancelled = true;
      if (audio.isPlaying) audio.stop();
      audio.disconnect();
      holder.remove(audio);
    };
  }, [audioSettings, autoplay, entry.category, entry.url, holder, loop, maxDistance, refDistance, rolloffFactor, soundName, volume]);

  return <primitive object={holder} {...groupProps} />;
}
