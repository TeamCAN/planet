import * as THREE from 'three';
import { create } from 'zustand';
import { biomeCatalog } from '@/features/biome';
import { BiomeId } from '@/features/biome/types';
import { SnowDepthField } from './SnowDepthField';

export interface SnowImpactHill {
  id: string;
  position: THREE.Vector3;
  radius: number;
  color: string;
  scoreIntensity: number;
}
export const SNOW_IMPACT_HILL_HEIGHT = 2.3;
export const SNOW_IMPACT_HILL_RADIUS_PER_SNOWBALL_DIAMETER = 4;
const IMPACT_HILL_MAX_COLOR_SCORE = 180;

export function getSnowImpactHillRadius(snowballRadius: number): number {
  return snowballRadius * 2 * SNOW_IMPACT_HILL_RADIUS_PER_SNOWBALL_DIAMETER;
}

export function getSnowImpactHillScore(radius: number): number {
  return Math.max(1, Math.round(radius * (biomeCatalog.get(BiomeId.ImpactHill).scorePerUnit ?? 10)));
}

function getSnowImpactHillColor(score: number): string {
  const biome = biomeCatalog.get(BiomeId.ImpactHill);
  const [from, to] = biome.scoreColorRange ?? [new THREE.Color('#f7fbff'), biome.color];
  const t = THREE.MathUtils.clamp(score / IMPACT_HILL_MAX_COLOR_SCORE, 0, 1) ** 0.75;
  return from.clone().lerp(to, t).getStyle();
}

interface State {
  hills: SnowImpactHill[];
  addHill: (position: THREE.Vector3, radius: number, id?: string) => string;
  clear: () => void;
}
let nextId = 1;
export const useSnowImpactHillStore = create<State>((set) => ({
  hills: [],
  addHill: (position, radius, id) => {
    const hillId = id ?? `local:${nextId++}`;
    const score = getSnowImpactHillScore(radius);
    set((state) => {
      if (state.hills.some((hill) => hill.id === hillId)) return state;
      SnowDepthField.clearSnowArea(position, radius);
      return {
        hills: [...state.hills, {
          id: hillId,
          position: position.clone(),
          radius,
          color: getSnowImpactHillColor(score),
          scoreIntensity: THREE.MathUtils.clamp(score / IMPACT_HILL_MAX_COLOR_SCORE, 0, 1) ** 0.75,
        }],
      };
    });
    return hillId;
  },
  clear: () => set({ hills: [] }),
}));
