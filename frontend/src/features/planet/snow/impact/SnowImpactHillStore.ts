import * as THREE from 'three';
import { create } from 'zustand';
import { SnowDepthField } from '../depth/SnowDepthField';

export const IMPACT_HILL_ANGULAR_SEGMENTS = 56;
export const IMPACT_HILL_RADIAL_CELLS = 8;
export const IMPACT_HILL_CELL_COUNT = IMPACT_HILL_ANGULAR_SEGMENTS * IMPACT_HILL_RADIAL_CELLS;
export const IMPACT_HILL_BITSET_BYTES = Math.ceil(IMPACT_HILL_CELL_COUNT / 8);
export const MAX_IMPACT_HILLS = 128;

const MIN_SOURCE_SCORE = 50;
const MAX_VISUAL_SCORE = 300;
const MIN_RADIUS = 4;
const MAX_RADIUS = 24;
const MIN_THICKNESS = 2.4;
const MAX_THICKNESS = 5;
const MIN_HEIGHT = 2.3;
const MAX_HEIGHT = 4.6;

export interface SnowImpactHill {
  id: string;
  creatorPeerId: string;
  position: THREE.Vector3;
  radius: number;
  height: number;
  thickness: number;
  sourceScore: number;
  totalReward: number;
  remainingReward: number;
  carvedCells: Uint8Array;
  revision: number;
  createdAt: number;
  color: string;
}

export interface SnowImpactHillData {
  id: string;
  creatorPeerId: string;
  position: { x: number; y: number; z: number };
  radius: number;
  height: number;
  thickness: number;
  sourceScore: number;
  totalReward: number;
  remainingReward: number;
  carvedCells: number[];
  revision: number;
  createdAt: number;
}

export interface SnowImpactHillCarveResult {
  hill: SnowImpactHill;
  awardedScore: number;
  removed: boolean;
}

function visualRatio(score: number): number {
  const value = Math.max(MIN_SOURCE_SCORE, Number.isFinite(score) ? score : MIN_SOURCE_SCORE);
  const ratio = (value - MIN_SOURCE_SCORE) / (MAX_VISUAL_SCORE - MIN_SOURCE_SCORE);
  return THREE.MathUtils.clamp(ratio, 0, 1);
}

export function getSnowImpactHillVisuals(sourceScore: number) {
  const t = visualRatio(sourceScore);
  return {
    radius: THREE.MathUtils.lerp(MIN_RADIUS, MAX_RADIUS, t),
    thickness: THREE.MathUtils.lerp(MIN_THICKNESS, MAX_THICKNESS, t),
    height: THREE.MathUtils.lerp(MIN_HEIGHT, MAX_HEIGHT, t),
    color: new THREE.Color('#ffffff').lerp(new THREE.Color('#5aa8d8'), t ** 0.75).getStyle(),
  };
}

export function createSnowImpactHillData(
  id: string,
  creatorPeerId: string,
  position: { x: number; y: number; z: number },
  sourceScore: number,
  createdAt = Date.now(),
): SnowImpactHillData {
  const safeScore = Math.max(0, Number.isFinite(sourceScore) ? sourceScore : 0);
  const visuals = getSnowImpactHillVisuals(safeScore);
  return {
    id,
    creatorPeerId,
    position,
    ...visuals,
    sourceScore: safeScore,
    totalReward: safeScore,
    remainingReward: safeScore,
    carvedCells: Array(IMPACT_HILL_BITSET_BYTES).fill(0),
    revision: 0,
    createdAt,
  };
}

function normalizeBitset(values?: readonly number[]): Uint8Array {
  const bitset = new Uint8Array(IMPACT_HILL_BITSET_BYTES);
  if (!values) return bitset;
  for (let i = 0; i < Math.min(values.length, bitset.length); i++) {
    bitset[i] = Number.isFinite(values[i]) ? THREE.MathUtils.clamp(Math.trunc(values[i]), 0, 255) : 0;
  }
  return bitset;
}

function isCarved(bitset: Uint8Array, index: number): boolean {
  return (bitset[index >> 3] & (1 << (index & 7))) !== 0;
}

function markCarved(bitset: Uint8Array, index: number): void {
  bitset[index >> 3] |= 1 << (index & 7);
}

export function isSnowImpactHillCellCarved(hill: SnowImpactHill, angular: number, radial: number): boolean {
  return isCarved(hill.carvedCells, angular * IMPACT_HILL_RADIAL_CELLS + radial);
}

export function getSnowImpactHillRadialNoise(position: THREE.Vector3, angle: number): number {
  return 1 + 0.12 * Math.sin(angle * 3 + position.x * 0.017)
    + 0.06 * Math.sin(angle * 7 + position.z * 0.023);
}

function distanceToSegmentSquared(point: THREE.Vector2, from: THREE.Vector2, to: THREE.Vector2): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared <= 1e-9) return point.distanceToSquared(from);
  const t = THREE.MathUtils.clamp(((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared, 0, 1);
  const px = from.x + dx * t;
  const py = from.y + dy * t;
  const ox = point.x - px;
  const oy = point.y - py;
  return ox * ox + oy * oy;
}

function tangentCoordinates(world: THREE.Vector3, hill: SnowImpactHill, tangent: THREE.Vector3, side: THREE.Vector3): THREE.Vector2 {
  const offset = world.clone().sub(hill.position);
  return new THREE.Vector2(offset.dot(tangent), offset.dot(side));
}

function carveHill(hill: SnowImpactHill, from: THREE.Vector3, to: THREE.Vector3, snowballRadius: number): SnowImpactHillCarveResult | null {
  if (!(snowballRadius > 0) || !Number.isFinite(snowballRadius)) return null;
  const up = hill.position.clone().normalize();
  const ref = Math.abs(up.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3().crossVectors(ref, up).normalize();
  const side = new THREE.Vector3().crossVectors(up, tangent).normalize();
  const localFrom = tangentCoordinates(from, hill, tangent, side);
  const localTo = tangentCoordinates(to, hill, tangent, side);
  const innerRadius = Math.max(0.05, hill.radius - hill.thickness * 0.5);
  const outerRadius = hill.radius + hill.thickness * 0.5;
  const minimumPathRadius = Math.sqrt(distanceToSegmentSquared(new THREE.Vector2(), localFrom, localTo));
  const maximumPathRadius = Math.max(localFrom.length(), localTo.length());
  if (minimumPathRadius > outerRadius * 1.2 + snowballRadius
    || maximumPathRadius < Math.max(0, innerRadius * 0.8 - snowballRadius)) return null;
  const radialStep = hill.thickness / IMPACT_HILL_RADIAL_CELLS;
  const angularStep = Math.PI * 2 / IMPACT_HILL_ANGULAR_SEGMENTS;
  const carvedCells = hill.carvedCells.slice();
  let removedArea = 0;
  const totalArea = Math.PI * (outerRadius ** 2 - innerRadius ** 2);

  for (let angular = 0; angular < IMPACT_HILL_ANGULAR_SEGMENTS; angular++) {
    const angle = (angular + 0.5) * angularStep;
    for (let radial = 0; radial < IMPACT_HILL_RADIAL_CELLS; radial++) {
      const index = angular * IMPACT_HILL_RADIAL_CELLS + radial;
      if (isCarved(carvedCells, index)) continue;
      const r0 = innerRadius + radial * radialStep;
      const r1 = r0 + radialStep;
      const centerRadius = (r0 + r1) * 0.5;
      const radialNoise = getSnowImpactHillRadialNoise(hill.position, angle);
      const visualCenterRadius = centerRadius * radialNoise;
      const center = new THREE.Vector2(Math.sin(angle) * visualCenterRadius, Math.cos(angle) * visualCenterRadius);
      const halfDiagonal = Math.hypot(radialStep * radialNoise * 0.5, visualCenterRadius * angularStep * 0.5);
      const reach = snowballRadius + halfDiagonal;
      if (distanceToSegmentSquared(center, localFrom, localTo) > reach * reach) continue;
      markCarved(carvedCells, index);
      removedArea += 0.5 * (r1 * r1 - r0 * r0) * angularStep;
    }
  }

  if (removedArea <= 0) return null;
  const fullyCarved = carvedCells.every((byte) => byte === 255);
  const proportionalReward = hill.totalReward * THREE.MathUtils.clamp(removedArea / Math.max(0.001, totalArea), 0, 1);
  const awardedScore = Math.min(hill.remainingReward, fullyCarved ? hill.remainingReward : proportionalReward);
  return {
    hill: {
      ...hill,
      carvedCells,
      remainingReward: Math.max(0, hill.remainingReward - awardedScore),
      revision: hill.revision + 1,
    },
    awardedScore,
    removed: fullyCarved,
  };
}

function fromData(data: SnowImpactHillData): SnowImpactHill | null {
  if (!data.id || !data.creatorPeerId || !data.position) return null;
  const numbers = [data.position.x, data.position.y, data.position.z, data.radius, data.height, data.thickness,
    data.sourceScore, data.totalReward, data.remainingReward, data.revision, data.createdAt];
  if (!numbers.every(Number.isFinite) || data.radius <= 0 || data.height < 0 || data.thickness <= 0) return null;
  return {
    ...data,
    position: new THREE.Vector3(data.position.x, data.position.y, data.position.z),
    remainingReward: THREE.MathUtils.clamp(data.remainingReward, 0, data.totalReward),
    carvedCells: normalizeBitset(data.carvedCells),
    color: getSnowImpactHillVisuals(data.sourceScore).color,
  };
}

export function serializeSnowImpactHill(hill: SnowImpactHill): SnowImpactHillData {
  return {
    id: hill.id,
    creatorPeerId: hill.creatorPeerId,
    position: { x: hill.position.x, y: hill.position.y, z: hill.position.z },
    radius: hill.radius,
    height: hill.height,
    thickness: hill.thickness,
    sourceScore: hill.sourceScore,
    totalReward: hill.totalReward,
    remainingReward: hill.remainingReward,
    carvedCells: Array.from(hill.carvedCells),
    revision: hill.revision,
    createdAt: hill.createdAt,
  };
}

interface State {
  hills: SnowImpactHill[];
  addHill: (data: SnowImpactHillData) => boolean;
  applyHill: (data: SnowImpactHillData) => boolean;
  removeHill: (id: string) => void;
  carveHills: (from: THREE.Vector3, to: THREE.Vector3, snowballRadius: number) => SnowImpactHillCarveResult[];
  clear: () => void;
}

export const useSnowImpactHillStore = create<State>((set, get) => ({
  hills: [],
  addHill: (data) => {
    const hill = fromData(data);
    if (!hill || get().hills.some((entry) => entry.id === hill.id)) return false;
    SnowDepthField.clearSnowArea(hill.position, hill.radius + hill.thickness * 0.5);
    set((state) => ({ hills: [...state.hills, hill].sort((a, b) => a.createdAt - b.createdAt).slice(-MAX_IMPACT_HILLS) }));
    return true;
  },
  applyHill: (data) => {
    const hill = fromData(data);
    if (!hill) return false;
    const existing = get().hills.find((entry) => entry.id === hill.id);
    if (existing && existing.revision >= hill.revision) return false;
    if (!existing) SnowDepthField.clearSnowArea(hill.position, hill.radius + hill.thickness * 0.5);
    set((state) => ({
      hills: [...state.hills.filter((entry) => entry.id !== hill.id), hill]
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(-MAX_IMPACT_HILLS),
    }));
    return true;
  },
  removeHill: (id) => set((state) => ({ hills: state.hills.filter((hill) => hill.id !== id) })),
  carveHills: (from, to, snowballRadius) => {
    if (!from.toArray().every(Number.isFinite) || !to.toArray().every(Number.isFinite)) return [];
    const results: SnowImpactHillCarveResult[] = [];
    for (const hill of get().hills) {
      const result = carveHill(hill, from, to, snowballRadius);
      if (result) results.push(result);
    }
    if (results.length > 0) {
      const byId = new Map(results.map((result) => [result.hill.id, result]));
      set((state) => ({
        hills: state.hills
          .map((hill) => byId.get(hill.id)?.hill ?? hill)
          .filter((hill) => !byId.get(hill.id)?.removed),
      }));
    }
    return results;
  },
  clear: () => set({ hills: [] }),
}));
