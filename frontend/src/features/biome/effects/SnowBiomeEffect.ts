import { BiomeId } from '../types';
import { useBiomeStore } from '../stores/useBiomeStore';
import { BiomeEffect, type BiomeEffectContext } from './BiomeEffect';

// Snow is the only biome where the snowball is allowed to grow while rolling.
export class SnowBiomeEffect extends BiomeEffect {
  readonly id = BiomeId.Snow;

  onEnter(_ctx: BiomeEffectContext): void {
    useBiomeStore.getState().setEffectParams({
      speedMultiplier: 1,
      frictionMultiplier: 1,
      growthEnabled: true,
    });
  }
}
