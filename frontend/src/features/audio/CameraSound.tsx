import { useEffect } from "react";
import { sound } from "@/features/audio/sound";
import type { SoundName } from "@/features/audio/soundCatalog";

interface CameraSoundProps { soundName: SoundName; volume?: number; loop?: boolean; }

// 바람/BGM처럼 거리 감쇠 없이 카메라(청자)에서 들리는 음원.
export function CameraSound({ soundName, volume = 1, loop = true }: CameraSoundProps) {
  useEffect(() => {
    let disposed = false;
    let playing: Awaited<ReturnType<typeof sound.play>> = null;
    void sound.play(soundName, { volume, loop }).then((audio) => {
      if (disposed && audio?.isPlaying) audio.stop();
      else playing = audio;
    });
    return () => {
      disposed = true;
      if (playing?.isPlaying) playing.stop();
    };
  }, [loop, soundName, volume]);
  return null;
}

