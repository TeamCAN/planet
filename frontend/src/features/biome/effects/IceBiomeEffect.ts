import { BiomeId } from '../types';
import { useBiomeStore } from '../stores/useBiomeStore';
import { BiomeEffect, type BiomeEffectContext } from './BiomeEffect';

// Lower friction makes braking/turning far less effective, producing a sliding feel.
const ICE_FRICTION_MULTIPLIER = 0.25;

export class IceBiomeEffect extends BiomeEffect {
  readonly id = BiomeId.Ice;

  onEnter(_ctx: BiomeEffectContext): void {
    useBiomeStore.getState().setEffectParams({
      speedMultiplier: 1,
      frictionMultiplier: ICE_FRICTION_MULTIPLIER,
      growthEnabled: false,
    });
  }
}
