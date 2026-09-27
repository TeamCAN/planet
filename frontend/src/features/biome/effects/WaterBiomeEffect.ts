import type * as THREE from 'three';
import { BiomeId } from '../types';
import { useBiomeStore } from '../stores/useBiomeStore';
import { BiomeEffect, type BiomeEffectContext } from './BiomeEffect';
import { usePlayerDeathStore } from '@/features/player/death';
import { sound } from '@/features/audio/sound';
import { WATER_DROWN_TIME_SECONDS } from '../waterTiming';
import { useSceneStore } from '@/scenes/stores/useSceneStore';

const WATER_SPEED_MULTIPLIER = 0.5;

// Underwater: slows the player, plays entry/ambient sound, and drowns them
// (via the existing death system) when the screen mask finishes filling.
export class WaterBiomeEffect extends BiomeEffect {
  readonly id = BiomeId.Underwater;
  private ambientAudio: THREE.Audio | null = null;

  onEnter(_ctx: BiomeEffectContext): void {
    useBiomeStore.getState().setEffectParams({
      speedMultiplier: WATER_SPEED_MULTIPLIER,
      frictionMultiplier: 1,
      growthEnabled: false,
    });
    useBiomeStore.getState().setUnderwaterElapsed(0);

    void sound.play('waterSplash', { volume: 0.8 });
    void sound.play('waterAmbient', { volume: 0.5, loop: true }).then((audio) => {
      this.ambientAudio = audio;
    });
  }

  onStay(ctx: BiomeEffectContext): void {
    if (useSceneStore.getState().currentScene === 'EMBER_PLANET') return;
    const deathStore = usePlayerDeathStore.getState();
    if (deathStore.status === 'dead') return;

    const elapsed = useBiomeStore.getState().underwaterElapsed + ctx.delta;
    useBiomeStore.getState().setUnderwaterElapsed(elapsed);

    if (elapsed >= WATER_DROWN_TIME_SECONDS) {
      // Consume the accumulated timer before changing the death state. This
      // prevents repeated per-frame death attempts and an immediate second
      // death if the player respawns before the biome tracker exits water.
      useBiomeStore.getState().setUnderwaterElapsed(0);
      deathStore.triggerDeath('environment', { autoRespawn: true });
    }
  }

  onExit(_ctx: BiomeEffectContext): void {
    useBiomeStore.getState().setUnderwaterElapsed(0);
    if (this.ambientAudio?.isPlaying) this.ambientAudio.stop();
    this.ambientAudio = null;
  }
}
