import * as THREE from 'three';
import { create } from 'zustand';
import { SnowDepthField } from './SnowDepthField';

export interface SnowImpactHill {
  id: string;
  position: THREE.Vector3;
  radius: number;
  height: number;
  thickness: number;
  score: number;
  color: string;
  scoreIntensity: number;
}
export const SNOW_IMPACT_HILL_HEIGHT = 2.3;
export const SNOW_IMPACT_HILL_RADIUS_PER_SNOWBALL_DIAMETER = 4;
const IMPACT_HILL_MAX_COLOR_SCORE = 180;
const IMPACT_HILL_SCORE_PER_RADIUS = 10;
const IMPACT_HILL_BASE_RADIUS = 4;
const IMPACT_HILL_RADIUS_PER_SCORE = 0.18;
const IMPACT_HILL_BASE_THICKNESS = 2.4;
const IMPACT_HILL_THICKNESS_PER_SCORE = 0.08;

export function getSnowImpactHillRadius(snowballRadius: number): number {
  return snowballRadius * 2 * SNOW_IMPACT_HILL_RADIUS_PER_SNOWBALL_DIAMETER;
}

export function getSnowImpactHillRadiusFromScore(score: number): number {
  return IMPACT_HILL_BASE_RADIUS + Math.max(0, score) * IMPACT_HILL_RADIUS_PER_SCORE;
}

export function getSnowImpactHillScore(radius: number): number {
  return Math.max(1, Math.round(Math.log1p(Math.max(0, radius)) * IMPACT_HILL_SCORE_PER_RADIUS));
}

export function getSnowImpactHillHeight(score: number): number {
  return SNOW_IMPACT_HILL_HEIGHT * (1 + THREE.MathUtils.clamp(score / IMPACT_HILL_MAX_COLOR_SCORE, 0, 1));
}

export function getSnowImpactHillThickness(score: number): number {
  return IMPACT_HILL_BASE_THICKNESS + Math.max(0, score) * IMPACT_HILL_THICKNESS_PER_SCORE;
}

export function getImpactHillCarveScore(
  from: THREE.Vector3,
  to: THREE.Vector3,
  snowballRadius: number,
  hills: readonly SnowImpactHill[],
): number {
  if (snowballRadius <= 0) return 0;
  const midpoint = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);
  const travelDistance = from.distanceTo(to);
  if (travelDistance <= 0) return 0;

  let score = 0;
  for (const hill of hills) {
    const hillUp = hill.position.clone().normalize();
    const offset = midpoint.clone().sub(hill.position);
    offset.addScaledVector(hillUp, -offset.dot(hillUp));
    const distance = offset.length();
    const innerRadius = Math.max(0, hill.radius - hill.thickness * 0.5);
    const outerRadius = hill.radius + hill.thickness * 0.5;
    if (distance < innerRadius - snowballRadius || distance > outerRadius + snowballRadius) continue;

    const ringArea = Math.PI * Math.max(0.001, outerRadius * outerRadius - innerRadius * innerRadius);
    const sweptArea = 2 * snowballRadius * travelDistance;
    score += hill.score * THREE.MathUtils.clamp(sweptArea / ringArea, 0, 1);
  }
  return score;
}

function getSnowImpactHillColor(height: number): string {
  const from = new THREE.Color('#ffffff');
  const to = new THREE.Color('#5aa8d8');
  const t = THREE.MathUtils.clamp((height / SNOW_IMPACT_HILL_HEIGHT - 1), 0, 1) ** 0.75;
  return from.clone().lerp(to, t).getStyle();
}

interface State {
  hills: SnowImpactHill[];
  addHill: (position: THREE.Vector3, radius: number, height: number, thickness: number, score: number, id?: string) => string;
  clear: () => void;
}
let nextId = 1;
export const useSnowImpactHillStore = create<State>((set) => ({
  hills: [],
  addHill: (position, radius, height, thickness, score, id) => {
    const hillId = id ?? `local:${nextId++}`;
    set((state) => {
      if (state.hills.some((hill) => hill.id === hillId)) return state;
      SnowDepthField.clearSnowArea(position, radius + thickness * 0.5);
      return {
        hills: [...state.hills, {
          id: hillId,
          position: position.clone(),
          radius,
          height,
          thickness,
          score,
          color: getSnowImpactHillColor(height),
          scoreIntensity: THREE.MathUtils.clamp(score / IMPACT_HILL_MAX_COLOR_SCORE, 0, 1) ** 0.75,
        }],
      };
    });
    return hillId;
  },
  clear: () => set({ hills: [] }),
}));
