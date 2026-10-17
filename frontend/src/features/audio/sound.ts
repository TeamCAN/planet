import * as THREE from "three";
import { soundCatalog, type SoundName } from "@/features/audio/soundCatalog";

type ActiveSound = {
  audio: THREE.Audio;
  baseVolume: number;
  category: "sfx" | "music";
};

export interface PlaySoundOptions {
  volume?: number;
  loop?: boolean;
}

class SoundService {
  private listener: THREE.AudioListener | null = null;
  private buffers = new Map<string, Promise<AudioBuffer>>();
  private active = new Set<ActiveSound>();
  private masterVolume = 1;
  private sfxVolume = 1;
  private musicVolume = 1;

  setListener(listener: THREE.AudioListener | null) { this.listener = listener; }
  getListener() { return this.listener; }

  setVolumes(master: number, sfx: number, music: number) {
    this.masterVolume = master;
    this.sfxVolume = sfx;
    this.musicVolume = music;
    this.active.forEach((item) => {
      const categoryVolume = item.category === "sfx" ? sfx : music;
      item.audio.setVolume(item.baseVolume * categoryVolume * master);
    });
  }

  load(url: string): Promise<AudioBuffer> {
    const cached = this.buffers.get(url);
    if (cached) return cached;
    const request = fetch(url).then(async (response) => {
      if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
        throw new Error(`Audio asset unavailable (${response.status}): ${url}`);
      }
      return THREE.AudioContext.getContext().decodeAudioData(await response.arrayBuffer());
    }).catch((error: unknown) => {
      this.buffers.delete(url);
      throw error;
    });
    this.buffers.set(url, request);
    return request;
  }

  async play(name: SoundName, options: PlaySoundOptions = {}): Promise<THREE.Audio | null> {
    const listener = this.listener;
    if (!listener) {
      console.warn(`[sound] AudioManager가 준비되기 전에 '${name}' 재생을 요청했습니다.`);
      return null;
    }
    const entry = soundCatalog[name];
    try {
      const buffer = await this.load(entry.url);
      if (this.listener !== listener) return null;
      const audio = new THREE.Audio(listener);
      audio.setBuffer(buffer);
      audio.setLoop(options.loop ?? false);
      const categoryVolume = entry.category === "sfx" ? this.sfxVolume : this.musicVolume;
      audio.setVolume((options.volume ?? 1) * categoryVolume * this.masterVolume);
      const activeSound: ActiveSound = {
        audio,
        baseVolume: options.volume ?? 1,
        category: entry.category,
      };
      this.active.add(activeSound);
      audio.onEnded = () => this.active.delete(activeSound);
      audio.play();
      return audio;
    } catch (error) {
      console.warn(`[sound] '${name}' 음원을 재생하지 못했습니다: ${entry.url}`, error);
      return null;
    }
  }

  stopAll() {
    this.active.forEach(({ audio }) => audio.isPlaying && audio.stop());
    this.active.clear();
  }
}

export const sound = new SoundService();
