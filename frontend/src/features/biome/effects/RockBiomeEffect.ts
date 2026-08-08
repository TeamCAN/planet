import { BiomeId } from '../types';
import { useBiomeStore } from '../stores/useBiomeStore';
import { BiomeEffect, type BiomeEffectContext } from './BiomeEffect';

// Rock has no buff/debuff of its own; it just restores the neutral baseline.
export class RockBiomeEffect extends BiomeEffect {
  readonly id = BiomeId.Rock;

  onEnter(_ctx: BiomeEffectContext): void {
    useBiomeStore.getState().setEffectParams({
      speedMultiplier: 1,
      frictionMultiplier: 1,
      growthEnabled: false,
    });
  }
}
