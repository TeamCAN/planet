import * as THREE from "three";
import { createNoise3D } from "simplex-noise";
import alea from "alea";
import { planetSettings } from "@/features/planet/constants";

// Shared with Geometry.ts's terrain generation so that any direction on the
// planet (not just existing mesh vertices) can have its exact surface height
// evaluated in O(1) — used by playerSpawn.ts to avoid scanning ~1M vertices.
const noise3D = createNoise3D(alea("seed"));

const MOUNTAIN_CENTERS = [
  new THREE.Vector3(0, -1, 0).normalize(),
  new THREE.Vector3(1, 0.1, 0).normalize(),
  new THREE.Vector3(-1, -0.2, 0.1).normalize(),
  new THREE.Vector3(0.2, 0.3, 1).normalize(),
  new THREE.Vector3(-0.3, 0.2, -1).normalize(),
  new THREE.Vector3(0.6, -0.6, 0.6).normalize(),
  new THREE.Vector3(-0.5, 0.5, -0.7).normalize(),
];

// icosahedron edge length on the unit sphere: 4 / sqrt(10 + 2*sqrt(5)) = 1.0515...
const EDGE_LEN_ON_UNIT = 1.0515 / planetSettings.detail;
export const TERRAIN_JITTER_MAGNITUDE = EDGE_LEN_ON_UNIT * planetSettings.vertexJitter;

function getFBM(
  x: number, y: number, z: number,
  octaves: number,
  persistence: number,
  lacunarity: number,
): number {
  let total = 0;
  let frequency = 1;
  let amplitude = 1;
  let maxValue = 0;

  for (let i = 0; i < octaves; i++) {
    total += noise3D(x * frequency, y * frequency, z * frequency) * amplitude;

    maxValue += amplitude;
    amplitude *= persistence;
    frequency *= lacunarity;
  }

  return total / maxValue; // returns a value in [-1, 1]
}

const _jitterBasisVecYZ = new THREE.Vector3();
const _jitterTangentA = new THREE.Vector3();
const _jitterTangentB = new THREE.Vector3();

// Nudges unitV sideways (tangentially) by a small noise-driven amount so mesh vertices
// don't look perfectly grid-aligned; mutates and re-normalizes unitV in place.
export function applyTangentialJitter(unitV: THREE.Vector3, magnitude: number) {
  // pick a helper axis that avoids a zero cross product near the poles
  const useY = Math.abs(unitV.y) < 0.99;
  _jitterBasisVecYZ.set(0, useY ? 1 : 0, useY ? 0 : 1);
  _jitterTangentA.crossVectors(_jitterBasisVecYZ, unitV).normalize();
  _jitterTangentB.crossVectors(unitV, _jitterTangentA);

  const jA = noise3D(unitV.x * 137.0, unitV.y * 137.0, unitV.z * 137.0);
  const jB = noise3D(unitV.x * 137.0 + 53.1, unitV.y * 137.0 - 17.7, unitV.z * 137.0 + 91.3);

  unitV
    .addScaledVector(_jitterTangentA, jA * magnitude)
    .addScaledVector(_jitterTangentB, jB * magnitude)
    .normalize();
}

function getMountainHeight(unitVertex: THREE.Vector3) {
  let totalMountainHeight = 0;
  MOUNTAIN_CENTERS.forEach(peakCenter => {
    const dot = unitVertex.dot(peakCenter);
    const weight = Math.max(0, (dot - planetSettings.mountainScaleFactor) / 0.15);
    const peakShape = Math.pow(weight, 12) * planetSettings.mountainHeight;
    totalMountainHeight += peakShape;
  });
  return totalMountainHeight;
}

function getAdjustedWaterDepth(baseElevation: number, seaLevel: number, vertex: THREE.Vector3) {
  const depth = seaLevel - baseElevation;
  const steepnessNoise = noise3D(vertex.x * 0.5, vertex.y * 0.5, vertex.z * 0.5);
  const steepness = 1.0 + steepnessNoise * 0.5;
  return seaLevel - Math.pow(depth, steepness) * 2.0;
}

const _warpedV = new THREE.Vector3();

// Computes the terrain elevation (offset from planetSettings.radius) for an already-jittered
// unit direction. Must be given the exact same unitV that fed the mesh generation for a
// given vertex in order to reproduce that vertex's height.
export function computeTerrainElevation(unitV: THREE.Vector3): number {
  const v = _warpedV.copy(unitV).multiplyScalar(planetSettings.radius);

  const wx = getFBM(v.x, v.y, v.z, 3, 0.5, 2.0) * 0.5;
  const wy = getFBM(v.y, v.z, v.x + 10, 3, 0.8, 2.0) * 0.5;
  const wz = getFBM(v.z, v.x, v.y + 20, 3, 0.1, 2.0) * 0.5;
  const warpedV = new THREE.Vector3(v.x + wx, v.y + wy, v.z + wz);

  const baseNoise = getFBM(
    warpedV.x * planetSettings.baseNoiseScale,
    warpedV.y * planetSettings.baseNoiseScale,
    warpedV.z * planetSettings.baseNoiseScale,
    5, 0.5, 2.0,
  ) * planetSettings.baseNoiseAmplitude;

  let finalElevation = baseNoise + getMountainHeight(unitV);

  if (finalElevation < planetSettings.seaLevel) {
    finalElevation = getAdjustedWaterDepth(finalElevation, planetSettings.seaLevel, warpedV);
  }

  const icePatch = noise3D(unitV.x * 2.5, unitV.y * 2.5, unitV.z * 2.5);
  const iceMask = THREE.MathUtils.smoothstep(icePatch, 0.4, 0.6);
  finalElevation = THREE.MathUtils.lerp(finalElevation, planetSettings.seaLevel + 0.5, iceMask);

  return finalElevation;
}

// Full pipeline (jitter + elevation) for an arbitrary direction, matching what
// Geometry.ts bakes into the mesh for that same direction. Returns a new Vector3.
export function getTerrainSurfacePosition(direction: THREE.Vector3): THREE.Vector3 {
  const unitV = direction.clone().normalize();
  if (TERRAIN_JITTER_MAGNITUDE > 0) {
    applyTangentialJitter(unitV, TERRAIN_JITTER_MAGNITUDE);
  }
  const elevation = computeTerrainElevation(unitV);
  return unitV.multiplyScalar(planetSettings.radius + elevation);
}
