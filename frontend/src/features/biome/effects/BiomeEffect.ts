import type { World } from 'koota';
import type { BiomeId } from '../types';

export interface BiomeEffectContext {
  readonly world: World;
  readonly delta: number;
}

// Base contract for a single biome's gameplay effect. Concrete biomes override only the
// lifecycle hooks they need; new biomes (desert, lava, ...) plug in without touching
// BiomeManager, the movement system, or any other existing biome (open-closed).
export abstract class BiomeEffect {
  abstract readonly id: BiomeId;

  onEnter(_ctx: BiomeEffectContext): void {}
  onStay(_ctx: BiomeEffectContext): void {}
  onExit(_ctx: BiomeEffectContext): void {}
}
