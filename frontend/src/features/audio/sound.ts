import * as THREE from "three";
import { soundCatalog, type SoundName } from "@/features/audio/soundCatalog";
import { useSettingsStore } from "@/features/accounts/settings/stores/useSettingsStore";

type ActiveSound = {
  audio: THREE.Audio<GainNode | PannerNode>;
  baseVolume: number;
  category: "sfx" | "music";
  distanceCurve?: "quadratic";
};

function setVoiceVolume(audio: THREE.Audio<GainNode | PannerNode>, volume: number) {
  // Three.setVolume approaches the target from the default gain of 1 over time.
  // Short gunshot transients can leak through even when the saved volume is zero.
  const gain = audio.gain.gain;
  gain.cancelScheduledValues(audio.context.currentTime);
  gain.setValueAtTime(volume, audio.context.currentTime);
}

export interface PlaySoundOptions {
  volume?: number;
  loop?: boolean;
  position?: { x: number; y: number; z: number };
  parent?: THREE.Object3D;
  refDistance?: number;
  maxDistance?: number;
  rolloffFactor?: number;
  distanceCurve?: "quadratic";
  /** Discard stationary one-shot requests outside their audible radius, before loading or allocating nodes. */
  cullOutsideRange?: boolean;
  signal?: AbortSignal;
}

class SoundService {
  private listener: THREE.AudioListener | null = null;
  private buffers = new Map<string, Promise<AudioBuffer>>();
  private active = new Set<ActiveSound>();
  private playbackRevision = 0;
  private masterVolume = 1;
  private sfxVolume = 1;
  private musicVolume = 1;
  private sourcePosition = new THREE.Vector3();
  private listenerPosition = new THREE.Vector3();

  private outsideAudibleRange(listener: THREE.AudioListener, options: PlaySoundOptions) {
    // Moving/looping sources may become audible later. Local non-spatial feedback must also remain intact.
    if (!options.cullOutsideRange || options.loop || options.parent || !options.position) return false;
    const distance = options.maxDistance ?? 100;
    if (!Number.isFinite(distance) || distance <= 0) return false;
    listener.getWorldPosition(this.listenerPosition);
    const dx = options.position.x - this.listenerPosition.x;
    const dy = options.position.y - this.listenerPosition.y;
    const dz = options.position.z - this.listenerPosition.z;
    return dx * dx + dy * dy + dz * dz >= distance * distance;
  }

  private applyVolume(item: ActiveSound) {
    const { audio } = item;
    let distanceGain = 1;
    if (item.distanceCurve === "quadratic" && audio instanceof THREE.PositionalAudio) {
      audio.getWorldPosition(this.sourcePosition);
      audio.listener.getWorldPosition(this.listenerPosition);
      const distance = this.sourcePosition.distanceTo(this.listenerPosition);
      const near = audio.getRefDistance(), far = audio.getMaxDistance();
      const remaining = THREE.MathUtils.clamp((far - distance) / Math.max(0.001, far - near), 0, 1);
      distanceGain = remaining * remaining;
    }
    setVoiceVolume(audio, item.baseVolume * this.masterVolume *
      (item.category === "sfx" ? this.sfxVolume : this.musicVolume) * distanceGain);
  }

  setListener(listener: THREE.AudioListener | null) {
    if (this.listener !== listener) this.stopAll();
    this.listener = listener;
  }
  getListener() { return this.listener; }

  updateSpatialAudio() {
    this.active.forEach((item) => {
      const { audio } = item;
      if (audio instanceof THREE.PositionalAudio) {
        audio.parent?.updateWorldMatrix(true, false);
        audio.updateMatrixWorld(true);
        if (item.distanceCurve) this.applyVolume(item);
      }
    });
  }

  setVolumes(master: number, sfx: number, music: number) {
    this.masterVolume = master;
    this.sfxVolume = sfx;
    this.musicVolume = music;
    this.active.forEach((item) => this.applyVolume(item));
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

  async play(name: SoundName, options?: PlaySoundOptions & { position?: never; parent?: never }): Promise<THREE.Audio | null>;
  async play(name: SoundName, options: PlaySoundOptions): Promise<THREE.Audio<GainNode | PannerNode> | null>;
  async play(name: SoundName, options: PlaySoundOptions = {}): Promise<THREE.Audio<GainNode | PannerNode> | null> {
    if (!soundCatalog[name].url) return null;
    const listener = this.listener;
    if (!listener) {
      console.warn(`[sound] AudioManager가 준비되기 전에 '${name}' 재생을 요청했습니다.`);
      return null;
    }
    const entry = soundCatalog[name];
    const revision = this.playbackRevision;
    try {
      if (options.signal?.aborted || this.outsideAudibleRange(listener, options)) return null;
      const buffer = await this.load(entry.url);
      if (this.listener !== listener || revision !== this.playbackRevision || options.signal?.aborted) return null;
      // The listener can move while a cold asset is loading.
      if (this.outsideAudibleRange(listener, options)) return null;
      const audio: THREE.Audio<GainNode | PannerNode> = options.position || options.parent ? new THREE.PositionalAudio(listener) : new THREE.Audio(listener);
      if (audio instanceof THREE.PositionalAudio) {
        // Linear reaches silence at maxDistance; inverse never reaches silence.
        audio.setDistanceModel("linear");
        audio.setRefDistance(options.refDistance ?? 4);
        audio.setMaxDistance(options.maxDistance ?? 100);
        // Custom curves use gain for distance; the panner still supplies HRTF direction.
        audio.setRolloffFactor(options.distanceCurve ? 0 : options.rolloffFactor ?? 1);
        if (options.position) audio.position.copy(options.position);
        options.parent?.add(audio);
      }
      audio.setBuffer(buffer);
      audio.setLoop(options.loop ?? false);
      const activeSound: ActiveSound = {
        audio,
        baseVolume: options.volume ?? 1,
        category: entry.category,
        distanceCurve: options.distanceCurve,
      };
      let connected = true;
      const release = () => {
        this.active.delete(activeSound);
        if (connected) {
          audio.disconnect();
          audio.gain.disconnect();
          connected = false;
        }
        audio.removeFromParent();
      };
      const play = audio.play.bind(audio), stop = audio.stop.bind(audio);
      audio.play = delay => {
        if (!connected) { audio.gain.connect(listener.getInput()); connected = true; }
        options.parent?.add(audio);
        this.applyVolume(activeSound);
        this.active.add(activeSound);
        try {
          const result = play(delay);
          audio.parent?.updateWorldMatrix(true, false);
          audio.updateMatrixWorld(true);
          return result;
        } catch (error) { release(); throw error; }
      };
      audio.stop = delay => {
        if (delay && audio.source) audio.source.addEventListener('ended', release, { once: true });
        const result = stop(delay); if (!delay) release(); return result;
      };
      audio.onEnded = () => { THREE.Audio.prototype.onEnded.call(audio); release(); };
      audio.play();
      return audio;
    } catch (error) {
      console.warn(`[sound] '${name}' 음원을 재생하지 못했습니다: ${entry.url}`, error);
      return null;
    }
  }

  stopAll() {
    this.playbackRevision++;
    this.active.forEach(({ audio }) => audio.isPlaying && audio.stop());
    this.active.clear();
  }
}

export const sound = new SoundService();

// Settings apply synchronously, including hydration and shots fired before React effects run.
const syncVolumes = () => {
  const { masterVolume, sfxVolume, musicVolume } = useSettingsStore.getState().settings.audio;
  sound.setVolumes(masterVolume, sfxVolume, musicVolume);
};
syncVolumes();
useSettingsStore.subscribe((state, previous) => {
  if (state.settings.audio !== previous.settings.audio) syncVolumes();
});
