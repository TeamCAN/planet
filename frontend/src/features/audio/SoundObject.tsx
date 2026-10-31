import { useEffect, useMemo } from "react";
import type { ThreeElements } from "@react-three/fiber";
import * as THREE from "three";
import { sound } from "@/features/audio/sound";
import { type SoundName } from "@/features/audio/soundCatalog";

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
  useEffect(() => {
    if (!autoplay) return;
    const controller = new AbortController();
    let audio: THREE.Audio<GainNode | PannerNode> | null = null;
    void sound.play(soundName, {
      parent: holder, volume, loop, refDistance, maxDistance, rolloffFactor,
      signal: controller.signal,
    }).then((voice) => {
      if (controller.signal.aborted) voice?.stop();
      else audio = voice;
    });
    return () => {
      controller.abort();
      audio?.stop();
    };
  }, [autoplay, holder, loop, maxDistance, refDistance, rolloffFactor, soundName, volume]);

  return <primitive object={holder} {...groupProps} />;
}
