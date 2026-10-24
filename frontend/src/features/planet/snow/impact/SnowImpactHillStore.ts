import * as THREE from 'three';
import { create } from 'zustand';

export const IMPACT_HILL_CLUSTER_COUNT = 7;
export const IMPACT_HILL_ANGULAR_SEGMENTS = 20;
export const IMPACT_HILL_RADIAL_CELLS = 4;
export const IMPACT_HILL_CELL_COUNT = IMPACT_HILL_CLUSTER_COUNT
  * IMPACT_HILL_ANGULAR_SEGMENTS
  * IMPACT_HILL_RADIAL_CELLS;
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
const MIN_CLUSTER_SPREAD_IN_THICKNESSES = 5;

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
  restoreAreas?: Array<{ center: { x: number; y: number; z: number }; radius: number }>;
}

export interface SnowImpactHillCarveResult {
  hill: SnowImpactHill;
  awardedScore: number;
  removed: boolean;
}

export interface SnowImpactHillCluster {
  centerX: number;
  centerY: number;
  radiusX: number;
  radiusY: number;
  height: number;
  rotation: number;
  noisePhase: number;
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

export function isSnowImpactHillCellCarved(
  hill: SnowImpactHill,
  cluster: number,
  angular: number,
  radial: number,
): boolean {
  const clusterOffset = cluster * IMPACT_HILL_ANGULAR_SEGMENTS * IMPACT_HILL_RADIAL_CELLS;
  return isCarved(hill.carvedCells, clusterOffset + angular * IMPACT_HILL_RADIAL_CELLS + radial);
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function randomGenerator(seed: number): () => number {
  let state = seed || 0x6d2b79f5;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function getSnowImpactHillClusters(hill: Pick<SnowImpactHill, 'id' | 'radius' | 'thickness' | 'height'>): SnowImpactHillCluster[] {
  const random = randomGenerator(hashString(hill.id));
  const angleOffset = random() * Math.PI * 2;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const spreadRadius = Math.max(hill.radius, hill.thickness * MIN_CLUSTER_SPREAD_IN_THICKNESSES);
  return Array.from({ length: IMPACT_HILL_CLUSTER_COUNT }, (_, index) => {
    const angle = angleOffset + index * goldenAngle + (random() - 0.5) * 0.28;
    const distanceRatio = 0.38 + ((index * 3) % IMPACT_HILL_CLUSTER_COUNT) / IMPACT_HILL_CLUSTER_COUNT * 0.5
      + random() * 0.07;
    const baseRadius = hill.thickness * (1.2 + random() * 0.45);
    const aspect = 0.72 + random() * 0.42;
    const rotation = random() * Math.PI;
    return {
      centerX: Math.sin(angle) * spreadRadius * distanceRatio,
      centerY: Math.cos(angle) * spreadRadius * distanceRatio,
      radiusX: baseRadius * aspect,
      radiusY: baseRadius / aspect,
      height: hill.height * (0.6 + random() * 0.3),
      rotation,
      noisePhase: rotation * 1.7,
    };
  });
}

export function getSnowImpactHillRadialNoise(cluster: SnowImpactHillCluster, angle: number): number {
  return 1 + 0.11 * Math.sin(angle * 3 + cluster.noisePhase)
    + 0.05 * Math.sin(angle * 7 - cluster.noisePhase * 1.7);
}

export function getSnowImpactHillExtent(hill: SnowImpactHill): number {
  return Math.max(hill.radius, hill.thickness * MIN_CLUSTER_SPREAD_IN_THICKNESSES) + hill.thickness * 2;
}

export function getSnowImpactHillClusterWorldPosition(
  hill: SnowImpactHill,
  cluster: SnowImpactHillCluster,
  target = new THREE.Vector3(),
): THREE.Vector3 {
  const up = hill.position.clone().normalize();
  const ref = Math.abs(up.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3().crossVectors(ref, up).normalize();
  const side = new THREE.Vector3().crossVectors(up, tangent).normalize();
  return target.copy(up).multiplyScalar(hill.position.length())
    .addScaledVector(tangent, cluster.centerX)
    .addScaledVector(side, cluster.centerY)
    .normalize()
    .multiplyScalar(hill.position.length());
}

export function getSnowImpactHillRestoreAreas(data: SnowImpactHillData) {
  const hill = fromData(data);
  if (!hill) return [];
  return getSnowImpactHillClusters(hill).map((cluster) => {
    const center = getSnowImpactHillClusterWorldPosition(hill, cluster);
    return {
      center: { x: center.x, y: center.y, z: center.z },
      radius: Math.max(cluster.radiusX, cluster.radiusY) * 0.75 * 1.35,
    };
  });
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
  const minimumPathRadius = Math.sqrt(distanceToSegmentSquared(new THREE.Vector2(), localFrom, localTo));
  if (minimumPathRadius > getSnowImpactHillExtent(hill) + snowballRadius) return null;
  const angularStep = Math.PI * 2 / IMPACT_HILL_ANGULAR_SEGMENTS;
  const carvedCells = hill.carvedCells.slice();
  let removedArea = 0;
  let totalArea = 0;
  const clusters = getSnowImpactHillClusters(hill);

  for (let clusterIndex = 0; clusterIndex < clusters.length; clusterIndex++) {
    const cluster = clusters[clusterIndex];
    totalArea += Math.PI * cluster.radiusX * cluster.radiusY;
    const cosRotation = Math.cos(cluster.rotation);
    const sinRotation = Math.sin(cluster.rotation);
    for (let angular = 0; angular < IMPACT_HILL_ANGULAR_SEGMENTS; angular++) {
      const angle = (angular + 0.5) * angularStep;
      const noise = getSnowImpactHillRadialNoise(cluster, angle);
      for (let radial = 0; radial < IMPACT_HILL_RADIAL_CELLS; radial++) {
        const index = clusterIndex * IMPACT_HILL_ANGULAR_SEGMENTS * IMPACT_HILL_RADIAL_CELLS
          + angular * IMPACT_HILL_RADIAL_CELLS + radial;
        if (isCarved(carvedCells, index)) continue;
        const t0 = radial / IMPACT_HILL_RADIAL_CELLS;
        const t1 = (radial + 1) / IMPACT_HILL_RADIAL_CELLS;
        const centerRatio = (t0 + t1) * 0.5 * noise;
        const ellipseX = Math.sin(angle) * cluster.radiusX * centerRatio;
        const ellipseY = Math.cos(angle) * cluster.radiusY * centerRatio;
        const center = new THREE.Vector2(
          cluster.centerX + ellipseX * cosRotation - ellipseY * sinRotation,
          cluster.centerY + ellipseX * sinRotation + ellipseY * cosRotation,
        );
        const radialReach = Math.max(cluster.radiusX, cluster.radiusY) / IMPACT_HILL_RADIAL_CELLS;
        const angularReach = Math.max(cluster.radiusX, cluster.radiusY) * centerRatio * angularStep * 0.5;
        const reach = snowballRadius + Math.hypot(radialReach * 0.5, angularReach);
        if (distanceToSegmentSquared(center, localFrom, localTo) > reach * reach) continue;
        markCarved(carvedCells, index);
        removedArea += 0.5 * (t1 * t1 - t0 * t0) * angularStep * cluster.radiusX * cluster.radiusY;
      }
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
    set((state) => ({ hills: [...state.hills, hill].sort((a, b) => a.createdAt - b.createdAt).slice(-MAX_IMPACT_HILLS) }));
    return true;
  },
  applyHill: (data) => {
    const hill = fromData(data);
    if (!hill) return false;
    const existing = get().hills.find((entry) => entry.id === hill.id);
    if (existing && existing.revision >= hill.revision) return false;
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
