import { BiomeId } from '../types';
import { useBiomeStore } from '../stores/useBiomeStore';
import { BiomeEffect, type BiomeEffectContext } from './BiomeEffect';

export class AutumnBiomeEffect extends BiomeEffect {
  readonly id: BiomeId;
  constructor(id: BiomeId) {
    super();
    this.id = id;
  }

  onEnter(_ctx: BiomeEffectContext): void {
    useBiomeStore.getState().setEffectParams({
      speedMultiplier: 1,
      frictionMultiplier: 1,
      growthEnabled: false,
    });
  }
}
