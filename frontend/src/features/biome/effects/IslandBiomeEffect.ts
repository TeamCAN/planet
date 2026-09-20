import { BiomeId } from '../types';
import { useBiomeStore } from '../stores/useBiomeStore';
import { BiomeEffect, type BiomeEffectContext } from './BiomeEffect';

export class IslandBiomeEffect extends BiomeEffect {
  readonly id = BiomeId.Island;

  onEnter(_ctx: BiomeEffectContext): void {
    useBiomeStore.getState().setEffectParams({
      speedMultiplier: 1,
      frictionMultiplier: 1,
      growthEnabled: true,
    });
  }
}
