import { create } from 'zustand';
import { BiomeId } from '../types';

interface BiomeEffectParams {
  speedMultiplier: number;
  frictionMultiplier: number;
  growthEnabled: boolean;
}

interface BiomeState extends BiomeEffectParams {
  currentBiome: BiomeId;
  isSnow: boolean;
  isIce: boolean;
  isRock: boolean;
  isWater: boolean;
  isIsland: boolean;
  underwaterElapsed: number;
  setBiome: (id: BiomeId) => void;
  setEffectParams: (params: Partial<BiomeEffectParams>) => void;
  setUnderwaterElapsed: (seconds: number) => void;
}

// Tracks which biome the local player currently stands on, plus the gameplay
// multipliers/flags the active BiomeEffect has pushed in. Read via getState()
// from movement/growth/death systems, following the same pattern as useItemEffectStore.
export const useBiomeStore = create<BiomeState>((set) => ({
  currentBiome: BiomeId.Snow,
  isSnow: true,
  isIce: false,
  isRock: false,
  isWater: false,
  isIsland: false,
  speedMultiplier: 1,
  frictionMultiplier: 1,
  growthEnabled: true,
  underwaterElapsed: 0,

  setBiome: (id) => set((s) => (s.currentBiome === id ? s : {
    currentBiome: id,
    isSnow: id === BiomeId.Snow || id === BiomeId.Island,
    isIce: id === BiomeId.Ice,
    isRock: id === BiomeId.Rock,
    isWater: id === BiomeId.Underwater,
    isIsland: id === BiomeId.Island,
  })),

  setEffectParams: (params) => set((s) => ({ ...s, ...params })),

  setUnderwaterElapsed: (seconds) => set((s) => (s.underwaterElapsed === seconds ? s : { underwaterElapsed: seconds })),
}));
