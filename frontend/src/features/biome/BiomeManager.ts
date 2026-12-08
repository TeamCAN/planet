import type { World } from 'koota';
import { BiomeId } from './types';
import { useBiomeStore } from './stores/useBiomeStore';
import { BiomeEffect, type BiomeEffectContext } from './effects/BiomeEffect';
import { SnowBiomeEffect } from './effects/SnowBiomeEffect';
import { IceBiomeEffect } from './effects/IceBiomeEffect';
import { RockBiomeEffect } from './effects/RockBiomeEffect';
import { WaterBiomeEffect } from './effects/WaterBiomeEffect';
import { IslandBiomeEffect } from './effects/IslandBiomeEffect';
import { AutumnBiomeEffect } from './effects/AutumnBiomeEffect';

// Drives biome onEnter/onStay/onExit lifecycle and keeps useBiomeStore in sync.
// To add a new biome later: add its BiomeId in types.ts, write a BiomeEffect subclass,
// and register() it below — no other file in this system needs to change.
class BiomeManager {
  private readonly effects = new Map<BiomeId, BiomeEffect>();
  private current: BiomeEffect | null = null;

  register(effect: BiomeEffect): void {
    this.effects.set(effect.id, effect);
  }

  private resolve(id: BiomeId): BiomeEffect {
    const effect = this.effects.get(id);
    if (!effect) throw new Error(`[BiomeManager] No BiomeEffect registered for biome id ${id}`);
    return effect;
  }

  // Call when the raycast-detected biome under the player changes.
  transitionTo(id: BiomeId, world: World): void {
    if (this.current?.id === id) return;

    const ctx: BiomeEffectContext = { world, delta: 0 };
    this.current?.onExit(ctx);
    this.current = this.resolve(id);
    this.current.onEnter(ctx);

    useBiomeStore.getState().setBiome(id);
  }

  // Call every frame while the player remains on the same biome.
  update(world: World, delta: number): void {
    this.current?.onStay({ world, delta });
  }
}

export const biomeManager = new BiomeManager();

biomeManager.register(new SnowBiomeEffect());
biomeManager.register(new IceBiomeEffect());
biomeManager.register(new RockBiomeEffect());
biomeManager.register(new WaterBiomeEffect());
biomeManager.register(new IslandBiomeEffect());
biomeManager.register(new AutumnBiomeEffect(BiomeId.AutumnForest));
biomeManager.register(new AutumnBiomeEffect(BiomeId.GoldenMeadow));
biomeManager.register(new AutumnBiomeEffect(BiomeId.Lakeshore));
