import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { ReferenceBroadleafBatch } from '@/features/planet/objects/tree/rendering/ReferenceBroadleafBatch';
import { ConiferBatch } from '@/features/planet/objects/tree/rendering/ConiferBatch';
import { RockBatch } from '@/features/planet/objects/rock/rendering/RockBatch';
import { BushBatch } from '@/features/planet/objects/bush/rendering/BushBatch';
import { DeadwoodBatch } from '@/features/planet/objects/tree/rendering/DeadwoodBatch';
import { BROADLEAF_PRESETS } from '@/features/planet/objects/tree/config/broadleafPresets';
import { CONIFER_PRESETS } from '@/features/planet/objects/tree/config/coniferPresets';
import { ROCK_PRESETS } from '@/features/planet/objects/rock/config/rockPresets';
import { BUSH_PRESETS } from '@/features/planet/objects/bush/config/bushPresets';
import { DEADWOOD_PRESETS } from '@/features/planet/objects/tree/config/deadwoodPresets';
import type { ProceduralObjectInstance } from '@/features/planet/objects/ProceduralPlanetObjects';
import { TerrainBiomeMaterial } from '@/features/graphic/materials/TerrainBiomeMaterial';
import { planetSettings } from '@/features/planet/constants';
import { TerrainSurfaceIndex } from '@/features/planet/terrainSurfaceIndex';
import {
  VEGETATION_RENDER_LAYER,
  WATER_DEPTH_EXCLUDED_LAYER,
} from '@/features/planet/renderLayers';
import EntryFbxDecor, { type EntryFbxPlacement } from './EntryFbxDecor';
import WaterRenderer from '@/features/planet/WaterRenderer';
import {
  BIOME_ATTRIBUTE,
  BIOME_WEIGHTS_ATTRIBUTE,
  BiomeId,
  getDominantBiomeId,
} from '@/features/biome';
import { IcePlateRenderer } from '@/features/planet/ice/IcePlateRenderer';

const RADIUS = planetSettings.radius;
// The Entry planet occupies only part of the screen. Reprocessing the gameplay
// mesh (detail 128) here blocks the browser main thread for several seconds.
// A dedicated lobby mesh keeps the silhouette smooth without duplicating the
// full-resolution gameplay terrain and its surface index.
const ENTRY_TERRAIN_DETAIL = 100;
const MINIATURE_CORE_RADIUS = RADIUS * 0.86;
const MINIATURE_WATER_RADIUS = MINIATURE_CORE_RADIUS + planetSettings.seaLevel;
const SOURCE_WATER_RADIUS = RADIUS + planetSettings.seaLevel;
const MINIATURE_WATER_SCALE = MINIATURE_WATER_RADIUS / SOURCE_WATER_RADIUS;
const MOUNTAIN_EXAGGERATION = 1.5;
const ENTRY_OBJECT_SCALE_BOOST = 1.65;
const RAY_START_RADIUS = RADIUS + planetSettings.mountainHeight + 100;
const MINIATURE_BROADLEAF_PRESETS = BROADLEAF_PRESETS.slice(0, 2);
const MINIATURE_BUSH_PRESETS = BUSH_PRESETS.slice(0, 2);
const MINIATURE_ROCK_PRESETS = [
  ROCK_PRESETS[2],
  ROCK_PRESETS[4],
  ROCK_PRESETS[5],
  ROCK_PRESETS[6],
] as const;
const TREE_SCALE = 5.1;
const CONIFER_SCALE = 5.475;
const BUSH_SCALE = 6.2;
const DEADWOOD_SCALE = 6.55;
const CLUSTER_COMPRESSION = 2.8;
const TREE_CLUSTER_SPREAD = 3.05;
const CLUSTER_DENSITY = 0.5;
const TREE_CLUSTER_DENSITY = 0.44;
const MIN_CLUSTER_OBJECT_SEPARATION_ANGLE = 0.11;
const MIN_CLUSTER_TO_CLUSTER_SEPARATION_ANGLE = 0.12;
const MAX_OBJECT_ELEVATION = 12;
const MAX_ROCK_ELEVATION = 12;
const MIN_OBJECT_SURFACE_ALIGNMENT = 0.82;
const TERRAIN_NORMAL_SOFTENING = 0.58;
const ROCK_MOUNTAIN_CLEARANCE_ANGLE = 0.18;
const ROCK_SCALE_MULTIPLIERS = [9.4, 6.7, 7.55, 7.2] as const;
const ROCK_VARIANT_SEQUENCE = [0, 0, 0, 2, 0, 3, 0, 0, 2, 0, 3, 0, 1, 1] as const;
const FBX_MODEL_SEQUENCE = [0, 3, 1, 4, 2, 3, 0, 5, 1, 4, 2, 3] as const;
const FBX_MODEL_HEIGHTS = [32.25, 15, 35.25, 24, 58, 34] as const;
const getEntryFbxHeight = (modelIndex: number) =>
  (FBX_MODEL_HEIGHTS[modelIndex] ?? 36)
  * (modelIndex <= 2 ? 1 : ENTRY_OBJECT_SCALE_BOOST);
const ENTRY_VIEW_ANGLE = 1.18;
const ENTRY_VIEW_DIRECTION = new THREE.Vector3(
  Math.cos(ENTRY_VIEW_ANGLE),
  0,
  Math.sin(ENTRY_VIEW_ANGLE),
);
const ENTRY_SCREEN_RIGHT = new THREE.Vector3(
  Math.sin(ENTRY_VIEW_ANGLE),
  0,
  -Math.cos(ENTRY_VIEW_ANGLE),
);
function createIslandCenter(angle: number, latitude: number) {
  const radial = Math.sqrt(1 - latitude * latitude);
  return new THREE.Vector3(
    Math.cos(angle) * radial,
    latitude,
    Math.sin(angle) * radial,
  ).normalize();
}

const ENTRY_ISLAND_CENTERS = [
  createIslandCenter(1.18, 0.2),
  createIslandCenter(2.76, -0.24),
  createIslandCenter(4.34, 0.3),
  createIslandCenter(5.88, -0.3),
] as const;
const FOREST_CAMP_DIRECTION = createIslandCenter(1.18, -0.4);
const FOREST_CAMP_CLEARING_ANGLE = 0.4;

function isOutsideForestCampClearing(position: readonly [number, number, number]) {
  const inverseLength = 1 / Math.max(0.0001, Math.hypot(...position));
  const alignment = position[0] * inverseLength * FOREST_CAMP_DIRECTION.x
    + position[1] * inverseLength * FOREST_CAMP_DIRECTION.y
    + position[2] * inverseLength * FOREST_CAMP_DIRECTION.z;
  return alignment < Math.cos(FOREST_CAMP_CLEARING_ANGLE);
}

function getEntryIslandIndex(position: readonly [number, number, number]) {
  const inverseLength = 1 / Math.max(0.0001, Math.hypot(...position));
  let bestIndex = 0;
  let bestDot = -Infinity;
  for (let index = 0; index < ENTRY_ISLAND_CENTERS.length; index++) {
    const center = ENTRY_ISLAND_CENTERS[index];
    const dot = position[0] * inverseLength * center.x
      + position[1] * inverseLength * center.y
      + position[2] * inverseLength * center.z;
    if (dot > bestDot) {
      bestDot = dot;
      bestIndex = index;
    }
  }
  return bestIndex;
}

function isInsideEntryIslandCore(
  position: readonly [number, number, number],
  islandIndex: number,
  minimumDominance = 0.1,
) {
  const inverseLength = 1 / Math.max(0.0001, Math.hypot(...position));
  const targetCenter = ENTRY_ISLAND_CENTERS[islandIndex];
  const targetAlignment = position[0] * inverseLength * targetCenter.x
    + position[1] * inverseLength * targetCenter.y
    + position[2] * inverseLength * targetCenter.z;
  let strongestOtherAlignment = -Infinity;
  for (let index = 0; index < ENTRY_ISLAND_CENTERS.length; index++) {
    if (index === islandIndex) continue;
    const center = ENTRY_ISLAND_CENTERS[index];
    strongestOtherAlignment = Math.max(
      strongestOtherAlignment,
      position[0] * inverseLength * center.x
        + position[1] * inverseLength * center.y
        + position[2] * inverseLength * center.z,
    );
  }
  return targetAlignment - strongestOtherAlignment >= minimumDominance;
}

function random01(seed: number) {
  const value = Math.sin(seed * 91.733) * 43758.5453;
  return value - Math.floor(value);
}

function createEntryTerrain() {
  const source = new THREE.IcosahedronGeometry(RADIUS, ENTRY_TERRAIN_DETAIL);
  const sourcePosition = source.getAttribute('position') as THREE.BufferAttribute;
  const sourceBiomeWeights = new Float32Array(sourcePosition.count * 4);
  const sourceBiomeIds = new Float32Array(sourcePosition.count);
  for (let index = 0; index < sourcePosition.count; index++) {
    sourceBiomeWeights[index * 4] = 1;
    sourceBiomeIds[index] = BiomeId.Snow;
  }
  source.setAttribute(
    BIOME_WEIGHTS_ATTRIBUTE,
    new THREE.BufferAttribute(sourceBiomeWeights, 4),
  );
  source.setAttribute(
    BIOME_ATTRIBUTE,
    new THREE.BufferAttribute(sourceBiomeIds, 1),
  );
  const sourceChunks = [source];
  const direction = new THREE.Vector3();
  const chunks = sourceChunks.map((source) => {
    const clone = source.clone();
    const position = clone.getAttribute('position') as THREE.BufferAttribute;
    const biomeWeights = clone.getAttribute(BIOME_WEIGHTS_ATTRIBUTE) as THREE.BufferAttribute;
    const biomeIds = clone.getAttribute(BIOME_ATTRIBUTE) as THREE.BufferAttribute;
    for (let index = 0; index < position.count; index++) {
      direction.fromBufferAttribute(position, index);
      const sourceRadius = direction.length();
      direction.normalize();
      const forward = direction.dot(ENTRY_VIEW_DIRECTION);
      const screenRight = direction.dot(ENTRY_SCREEN_RIGHT);
      const latitude = direction.y;
      let islandMask = 0;
      let strongestIslandSignal = -Infinity;
      let secondIslandSignal = -Infinity;
      for (let islandIndex = 0; islandIndex < ENTRY_ISLAND_CENTERS.length; islandIndex++) {
        const islandBoundaryNoise = Math.sin(
          direction.x * (13 + islandIndex * 2.1)
          + direction.z * (9 - islandIndex * 1.3),
        ) * 0.05
          + Math.sin(direction.y * (21 + islandIndex * 3) - direction.z * 7) * 0.032
          + Math.sin((direction.x + direction.y) * (29 + islandIndex * 2)) * 0.016;
        const islandSignal = direction.dot(ENTRY_ISLAND_CENTERS[islandIndex])
          + islandBoundaryNoise;
        if (islandSignal > strongestIslandSignal) {
          secondIslandSignal = strongestIslandSignal;
          strongestIslandSignal = islandSignal;
        } else if (islandSignal > secondIslandSignal) {
          secondIslandSignal = islandSignal;
        }
        islandMask = Math.max(
          islandMask,
          THREE.MathUtils.smoothstep(islandSignal, 0.57, 0.67),
        );
      }
      const islandSeparation = strongestIslandSignal - secondIslandSignal;
      const corridorMeander = Math.sin(direction.x * 17 - direction.z * 13) * 0.009
        + Math.sin(direction.y * 29 + direction.x * 7) * 0.006;
      const corridorCore = 1 - THREE.MathUtils.smoothstep(
        islandSeparation,
        0.024 + corridorMeander,
        0.072 + corridorMeander,
      );
      const corridorShelf = 1 - THREE.MathUtils.smoothstep(
        islandSeparation,
        0.04 + corridorMeander,
        0.145 + corridorMeander,
      );
      const bayVariation = THREE.MathUtils.smoothstep(
        Math.sin(direction.x * 11 + direction.y * 15 - direction.z * 9)
          + Math.sin(direction.z * 23 - direction.x * 5) * 0.55,
        -0.7,
        0.85,
      );
      const seaCorridor = THREE.MathUtils.clamp(
        corridorCore * 0.94 + corridorShelf * (0.18 + bayVariation * 0.42),
        0,
        1,
      );
      islandMask *= 1 - seaCorridor * 0.9;
      const outsideIsland = 1 - islandMask;
      const coastBand = 1 - THREE.MathUtils.smoothstep(
        Math.abs(islandMask - 0.5),
        0.08,
        0.46,
      );
      const shoreRockNoise = Math.sin(direction.x * 13 + direction.z * 9) * 0.62
        + Math.sin(direction.y * 21 - direction.x * 7) * 0.38;
      const shoreRockPatches = THREE.MathUtils.smoothstep(shoreRockNoise, -0.48, 0.68);
      const rockyShoreMask = THREE.MathUtils.smoothstep(islandMask, 0.58, 0.76)
        * (1 - THREE.MathUtils.smoothstep(islandMask, 0.9, 0.985))
        * (0.22 + shoreRockPatches * 0.62);
      const regionMask = THREE.MathUtils.smoothstep(forward, 0.1, 0.56)
        * THREE.MathUtils.smoothstep(screenRight, -0.08, 0.2)
        * (1 - THREE.MathUtils.smoothstep(latitude, 0.18, 0.46))
        * outsideIsland;
      const meanderCenter = 0.31
        + Math.sin(latitude * 8.5 + forward * 2.2) * 0.1
        + Math.sin(latitude * 19 - forward * 3.1) * 0.035;
      const riverDistance = Math.abs(screenRight - meanderCenter);
      const riverCore = (1 - THREE.MathUtils.smoothstep(riverDistance, 0.045, 0.105))
        * regionMask;
      const riverShelf = (1 - THREE.MathUtils.smoothstep(riverDistance, 0.1, 0.23))
        * regionMask;
      const basinDistance = Math.sqrt(
        Math.pow((screenRight - 0.38) / 0.78, 2)
        + Math.pow((latitude + 0.28) / 0.64, 2),
      );
      const oceanMask = (1 - THREE.MathUtils.smoothstep(basinDistance, 0.58, 1.12))
        * THREE.MathUtils.smoothstep(forward, -0.02, 0.48)
        * outsideIsland;
      const oceanCore = (1 - THREE.MathUtils.smoothstep(basinDistance, 0.34, 0.76))
        * THREE.MathUtils.smoothstep(forward, 0.04, 0.42)
        * outsideIsland;
      const shorelineVariation = Math.sin(direction.x * 19 + direction.z * 13) * 0.026
        + Math.sin(direction.y * 27 - direction.x * 9) * 0.014;
      const iceFloeNoise = (
        Math.sin(direction.x * 17 + direction.z * 11)
        + Math.sin(direction.y * 23 - direction.z * 9)
      ) * 0.5;
      const frozenCoast = oceanMask
        * (1 - THREE.MathUtils.smoothstep(oceanCore, 0.18, 0.72));
      const oceanFloes = oceanCore
        * THREE.MathUtils.smoothstep(iceFloeNoise, 0.58, 0.88)
        * 0.72;
      const packIceNoise = (
        Math.sin(direction.x * 7 + direction.y * 5)
        + Math.sin(direction.z * 11 - direction.x * 4)
        + Math.sin((direction.y - direction.z) * 13)
        + 3
      ) / 6;
      const polarAlignment = Math.abs(direction.dot(ENTRY_ISLAND_CENTERS[0]));
      const polarIce = THREE.MathUtils.smoothstep(polarAlignment, 0.18, 0.74);
      const packIceMass = THREE.MathUtils.smoothstep(
        packIceNoise + polarIce * 0.48,
        0.42,
        0.77,
      );
      const crackField = Math.abs(
        Math.sin(direction.x * 9 - direction.z * 7 + direction.y * 4)
          + Math.sin(direction.y * 15 + direction.z * 5) * 0.38,
      );
      const openWaterCracks = outsideIsland
        * packIceMass
        * (1 - THREE.MathUtils.smoothstep(crackField, 0.055, 0.19));
      const globalPackIce = outsideIsland
        * packIceMass
        * (0.7 + polarIce * 0.24)
        * (1 - openWaterCracks * 0.78);
      const globalOpenWater = outsideIsland
        * THREE.MathUtils.clamp(0.24 + (1 - packIceMass) * 0.82 + openWaterCracks * 0.68, 0, 1);
      const corridorWater = THREE.MathUtils.smoothstep(seaCorridor, 0.12, 0.62);
      const originalElevation = sourceRadius - RADIUS;
      const coastalIceConversion = coastBand
        * (1 - THREE.MathUtils.smoothstep(originalElevation, 1.5, 11))
        * (1 - corridorWater);
      const generatedIceInfluence = THREE.MathUtils.clamp(
        (Math.max(
          riverShelf * 0.88,
          frozenCoast,
          oceanFloes,
          globalPackIce,
          coastalIceConversion * 0.96,
        )
          + shorelineVariation
          - riverCore * 0.52
          - seaCorridor * 0.82)
          * (1 - coastBand * 0.58)
          * (1 - corridorWater * 0.98),
        0,
        1,
      );
      const solidIslandCore = THREE.MathUtils.smoothstep(islandMask, 0.94, 0.995);
      const forcedSeaIce = (1 - solidIslandCore) * (1 - corridorWater);
      const iceInfluence = Math.max(generatedIceInfluence, forcedSeaIce * 0.98)
        * (1 - rockyShoreMask * 0.84);
      const coastalWaterInfluence = THREE.MathUtils.clamp(
        (Math.max(
          riverCore * 1.12,
          oceanMask * 0.78,
          oceanCore * 1.18,
          globalOpenWater,
        ) - iceInfluence * 0.56)
          * (1 - coastBand * 0.72),
        0,
        1,
      );
      // Outside the authored islands there are only two valid surfaces: water or ice.
      // Resolve the ocean almost immediately so no snowy transition fragments survive.
      const openOceanCoverage = THREE.MathUtils.smoothstep(outsideIsland, 0.002, 0.035);
      const iceContactCoverage = THREE.MathUtils.smoothstep(iceInfluence, 0.004, 0.18);
      const waterInfluence = Math.max(
        coastalWaterInfluence,
        corridorWater,
        openOceanCoverage * (1 - iceInfluence),
        iceContactCoverage * (1 - iceInfluence),
      ) * (1 - rockyShoreMask * 0.84);
      // Never allow the snowy base terrain to show through between sea ice and water.
      // Once a vertex belongs to the ocean, its non-ice remainder must be water,
      // not the original snowy terrain, including the exact ice/ocean boundary.
      const oceanSurfaceCoverage = Math.max(
        openOceanCoverage,
        corridorWater,
        iceContactCoverage,
      );

      let entryElevation = originalElevation > 0
        ? originalElevation * MOUNTAIN_EXAGGERATION
        : originalElevation;
      entryElevation = THREE.MathUtils.lerp(
        entryElevation,
        planetSettings.seaLevel + 1.25 + shorelineVariation * 3,
        coastBand * 0.82,
      );
      entryElevation = THREE.MathUtils.lerp(
        entryElevation,
        planetSettings.seaLevel + 0.42,
        iceInfluence * 0.92,
      );
      entryElevation = THREE.MathUtils.lerp(
        entryElevation,
        planetSettings.seaLevel - 5.5,
        waterInfluence,
      );
      const radius = MINIATURE_CORE_RADIUS + entryElevation;
      direction.multiplyScalar(radius);
      position.setXYZ(index, direction.x, direction.y, direction.z);

      if (biomeWeights && biomeIds && (
        iceInfluence > 0.02
        || waterInfluence > 0.02
        || rockyShoreMask > 0.02
      )) {
        const influence = Math.max(iceInfluence, waterInfluence);
        const landRemainder = (1 - influence) * (1 - oceanSurfaceCoverage);
        const snow = biomeWeights.getX(index) * landRemainder * (1 - rockyShoreMask);
        const rock = Math.max(biomeWeights.getY(index) * landRemainder, rockyShoreMask);
        const ice = Math.max(
          biomeWeights.getZ(index) * (1 - waterInfluence),
          iceInfluence,
        ) * (1 - rockyShoreMask);
        const underwater = Math.max(
          biomeWeights.getW(index),
          waterInfluence,
          oceanSurfaceCoverage * (1 - iceInfluence),
        ) * (1 - rockyShoreMask);
        const total = Math.max(0.0001, snow + rock + ice + underwater);
        biomeWeights.setXYZW(index, snow / total, rock / total, ice / total, underwater / total);
        biomeIds.setX(index, getDominantBiomeId(
          snow / total,
          rock / total,
          ice / total,
          underwater / total,
        ));
      }
    }
    position.needsUpdate = true;
    if (biomeWeights) biomeWeights.needsUpdate = true;
    if (biomeIds) biomeIds.needsUpdate = true;
    clone.computeVertexNormals();
    const normal = clone.getAttribute('normal') as THREE.BufferAttribute;
    for (let index = 0; index < normal.count; index++) {
      direction.fromBufferAttribute(position, index).normalize();
      const nx = THREE.MathUtils.lerp(normal.getX(index), direction.x, TERRAIN_NORMAL_SOFTENING);
      const ny = THREE.MathUtils.lerp(normal.getY(index), direction.y, TERRAIN_NORMAL_SOFTENING);
      const nz = THREE.MathUtils.lerp(normal.getZ(index), direction.z, TERRAIN_NORMAL_SOFTENING);
      direction.set(nx, ny, nz).normalize();
      normal.setXYZ(index, direction.x, direction.y, direction.z);
    }
    normal.needsUpdate = true;
    clone.computeBoundingSphere();
    return clone;
  });
  const surfaceIndex = new TerrainSurfaceIndex(chunks);
  return { chunks, surfaceIndex };
}

type EntryTerrain = ReturnType<typeof createEntryTerrain>;
let cachedEntryTerrain: EntryTerrain | undefined;

function getCachedEntryTerrain() {
  cachedEntryTerrain ??= createEntryTerrain();
  return cachedEntryTerrain;
}

function sampleObjectRadius(
  surfaceIndex: TerrainSurfaceIndex,
  direction: THREE.Vector3,
  maximumElevation: number,
  footprintClearanceAngle: number,
) {
  const tangent = new THREE.Vector3(-direction.y, direction.x, 0);
  if (tangent.lengthSq() < 0.001) tangent.set(1, 0, 0);
  tangent.normalize();
  const bitangent = new THREE.Vector3().crossVectors(direction, tangent).normalize();
  const probe = new THREE.Vector3();
  let centerRadius: number | null = null;

  // Check the center plus two rings covering the object's full visual footprint.
  for (let ring = 0; ring <= 2; ring++) {
    const probeCount = ring === 0 ? 1 : 12;
    const angleFromCenter = footprintClearanceAngle * ring * 0.5;
    const radialWeight = Math.cos(angleFromCenter);
    const tangentWeight = Math.sin(angleFromCenter);
    for (let index = 0; index < probeCount; index++) {
      const angle = probeCount === 1 ? 0 : index * Math.PI * 2 / probeCount;
      probe.copy(direction).multiplyScalar(radialWeight)
        .addScaledVector(tangent, Math.cos(angle) * tangentWeight)
        .addScaledVector(bitangent, Math.sin(angle) * tangentWeight)
        .normalize();
      const sample = surfaceIndex.sample(probe.x, probe.y, probe.z, RAY_START_RADIUS);
      if (!sample) return null;

      const sourceRadius = Math.hypot(...sample.position);
      const elevation = sourceRadius - MINIATURE_CORE_RADIUS;
      const surfaceAlignment = sample.normal[0] * probe.x
        + sample.normal[1] * probe.y
        + sample.normal[2] * probe.z;
      const touchesWater = sample.biomeId === BiomeId.Ice
        || sample.biomeId === BiomeId.Underwater
        || sample.biomeWeights[2] > 0.08
        || sample.biomeWeights[3] > 0.08
        || elevation <= planetSettings.seaLevel + 2;
      if (
        touchesWater
        || elevation > maximumElevation
        || surfaceAlignment < MIN_OBJECT_SURFACE_ALIGNMENT
      ) return null;

      if (ring === 0) centerRadius = sourceRadius;
    }
  }
  return centerRadius;
}

function hasMountainNearby(
  surfaceIndex: TerrainSurfaceIndex,
  direction: THREE.Vector3,
  tangent: THREE.Vector3,
  bitangent: THREE.Vector3,
  probe: THREE.Vector3,
) {
  tangent.set(-direction.y, direction.x, 0);
  if (tangent.lengthSq() < 0.001) tangent.set(1, 0, 0);
  tangent.normalize();
  bitangent.crossVectors(direction, tangent).normalize();

  const radialWeight = Math.cos(ROCK_MOUNTAIN_CLEARANCE_ANGLE);
  const tangentWeight = Math.sin(ROCK_MOUNTAIN_CLEARANCE_ANGLE);
  for (let index = 0; index < 8; index++) {
    const angle = index * Math.PI * 0.25;
    probe.copy(direction).multiplyScalar(radialWeight)
      .addScaledVector(tangent, Math.cos(angle) * tangentWeight)
      .addScaledVector(bitangent, Math.sin(angle) * tangentWeight)
      .normalize();
    const sample = surfaceIndex.sample(probe.x, probe.y, probe.z, RAY_START_RADIUS);
    if (sample && Math.hypot(...sample.position) - MINIATURE_CORE_RADIUS > MAX_OBJECT_ELEVATION) {
      return true;
    }
  }
  return false;
}

function overlapsPlacementRegion(
  direction: THREE.Vector3,
  placements: readonly { readonly position: readonly [number, number, number] }[],
  clearanceAngle: number,
  startIndex = 0,
  endIndex = placements.length,
) {
  const minimumDot = Math.cos(clearanceAngle);
  for (let index = startIndex; index < endIndex; index++) {
    const placement = placements[index];
    if (!placement) continue;
    const [x, y, z] = placement.position;
    const inverseLength = 1 / Math.hypot(x, y, z);
    if (
      direction.x * x * inverseLength
        + direction.y * y * inverseLength
        + direction.z * z * inverseLength
      > minimumDot
    ) return true;
  }
  return false;
}

interface PlacementCluster {
  readonly angle: number;
  readonly latitude: number;
  readonly count: number;
  readonly angleSpread: number;
  readonly latitudeSpread: number;
}

interface ClusteredPlacement extends ProceduralObjectInstance {
  readonly clusterIndex: number;
}

const guaranteedPlacementCache = new Map<number, ClusteredPlacement[]>();
const artDirectedPlacementCache = new Map<number, ClusteredPlacement[]>();

function createIslandFillClusters(
  centerAngle: number,
  centerLatitude: number,
  count: number,
  seedOffset = 0,
): PlacementCluster[] {
  const angleOffsets = [-0.62, -0.31, 0, 0.31, 0.62];
  const latitudeOffsets = [-0.44, -0.2, 0.04, 0.28, 0.52];
  const clusters: PlacementCluster[] = [];
  for (let row = 0; row < latitudeOffsets.length; row++) {
    for (let column = 0; column < angleOffsets.length; column++) {
      const index = row * angleOffsets.length + column;
      const jitter = (random01(seedOffset + index * 13 + 1) - 0.5) * 0.1;
      clusters.push({
        angle: centerAngle + angleOffsets[column] + jitter,
        latitude: THREE.MathUtils.clamp(
          centerLatitude + latitudeOffsets[row]
            + (random01(seedOffset + index * 13 + 2) - 0.5) * 0.08,
          -0.88,
          0.88,
        ),
        count,
        angleSpread: 0.13,
        latitudeSpread: 0.1,
      });
    }
  }
  return clusters;
}

function createGuaranteedIslandPlacements(
  surfaceIndex: TerrainSurfaceIndex,
  islandIndex: number,
  targetCount: number,
  seed: number,
  footprintClearanceAngle: number,
  occupiedPlacements: readonly ProceduralObjectInstance[] = [],
): ClusteredPlacement[] {
  const cached = guaranteedPlacementCache.get(seed);
  if (cached) return cached;
  const center = ENTRY_ISLAND_CENTERS[islandIndex];
  const tangent = new THREE.Vector3(-center.z, 0, center.x).normalize();
  const bitangent = new THREE.Vector3().crossVectors(center, tangent).normalize();
  const direction = new THREE.Vector3();
  const placements: ClusteredPlacement[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let attempt = 0; attempt < targetCount * 90 && placements.length < targetCount; attempt++) {
    const radialAngle = Math.sqrt(random01(seed + attempt * 5)) * 0.68;
    const azimuth = attempt * goldenAngle + random01(seed + attempt * 5 + 1) * 0.28;
    direction.copy(center).multiplyScalar(Math.cos(radialAngle))
      .addScaledVector(tangent, Math.cos(azimuth) * Math.sin(radialAngle))
      .addScaledVector(bitangent, Math.sin(azimuth) * Math.sin(radialAngle))
      .normalize();
    // Treat each decorative instance as a spherical rigid-body footprint during packing.
    // Larger object families (notably rocks and FBX props) therefore reserve more room.
    const collisionRadius = Math.max(0.075, footprintClearanceAngle * 1.18);
    if (overlapsPlacementRegion(direction, placements, collisionRadius)
      || overlapsPlacementRegion(direction, occupiedPlacements, collisionRadius)) continue;
    const radius = sampleObjectRadius(
      surfaceIndex,
      direction,
      MAX_OBJECT_ELEVATION,
      footprintClearanceAngle,
    );
    if (radius === null) continue;
    placements.push({
      id: `island-${islandIndex}-${seed}-${attempt}`,
      clusterIndex: placements.length % 25,
      position: [direction.x * radius, direction.y * radius, direction.z * radius],
      normal: [direction.x, direction.y, direction.z],
      random: random01(seed + attempt * 5 + 2),
      variantRandom: random01(seed + attempt * 5 + 3),
    });
  }
  guaranteedPlacementCache.set(seed, placements);
  return placements;
}

function createArtDirectedPlacements(
  surfaceIndex: TerrainSurfaceIndex,
  clusters: readonly PlacementCluster[],
  seed: number,
  mountainAffinity: 'none' | 'avoid' | 'near' = 'none',
  forbiddenPlacements: readonly ProceduralObjectInstance[] = [],
  placementClearanceAngle = 0,
  maximumElevation = MAX_OBJECT_ELEVATION,
  clusterSpread = CLUSTER_COMPRESSION,
  clusterDensity = CLUSTER_DENSITY,
  footprintClearanceAngle = 0.09,
) {
  const cached = artDirectedPlacementCache.get(seed);
  if (cached) return cached;
  const result: ClusteredPlacement[] = [];
  const direction = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const bitangent = new THREE.Vector3();
  const probe = new THREE.Vector3();
  let placementIndex = 0;
  for (let clusterIndex = 0; clusterIndex < clusters.length; clusterIndex++) {
    const cluster = clusters[clusterIndex];
    if (!cluster) continue;
    const targetCount = Math.max(1, Math.round(cluster.count * clusterDensity));
    const clusterStartIndex = result.length;
    let acceptedCount = 0;
    let attemptCount = 0;
    while (acceptedCount < targetCount && attemptCount < cluster.count * 28) {
      const candidateIndex = placementIndex + attemptCount;
      const angle = cluster.angle
        + (random01(seed + candidateIndex * 7) - 0.5)
          * cluster.angleSpread
          * clusterSpread;
      const y = THREE.MathUtils.clamp(
        cluster.latitude
          + (random01(seed + candidateIndex * 7 + 1) - 0.5)
            * cluster.latitudeSpread
            * clusterSpread,
        -0.96,
        0.96,
      );
      const radial = Math.sqrt(Math.max(0, 1 - y * y));
      direction.set(Math.cos(angle) * radial, y, Math.sin(angle) * radial).normalize();
      if (
        clusterStartIndex > 0
        && overlapsPlacementRegion(
          direction,
          result,
          MIN_CLUSTER_TO_CLUSTER_SEPARATION_ANGLE,
          0,
          clusterStartIndex,
        )
      ) {
        attemptCount++;
        continue;
      }
      if (
        overlapsPlacementRegion(
          direction,
          result,
          MIN_CLUSTER_OBJECT_SEPARATION_ANGLE,
          clusterStartIndex,
        )
      ) {
        attemptCount++;
        continue;
      }
      if (
        forbiddenPlacements.length > 0
        && overlapsPlacementRegion(direction, forbiddenPlacements, placementClearanceAngle)
      ) {
        attemptCount++;
        continue;
      }
      const radius = sampleObjectRadius(
        surfaceIndex,
        direction,
        maximumElevation,
        footprintClearanceAngle,
      );
      attemptCount++;
      if (radius === null) continue;
      const mountainNearby = mountainAffinity === 'none'
        ? false
        : hasMountainNearby(surfaceIndex, direction, tangent, bitangent, probe);
      if (mountainAffinity === 'avoid' && mountainNearby) continue;
      if (mountainAffinity === 'near' && !mountainNearby) continue;
      result.push({
        id: `entry-${seed}-${candidateIndex}`,
        clusterIndex,
        position: [direction.x * radius, direction.y * radius, direction.z * radius],
        normal: [direction.x, direction.y, direction.z],
        random: random01(seed + candidateIndex * 7 + 2),
        variantRandom: random01(seed + candidateIndex * 7 + 3),
      });
      acceptedCount++;
    }
    placementIndex += attemptCount;
  }
  artDirectedPlacementCache.set(seed, result);
  return result;
}

interface MiniatureCampProps {
  readonly surfaceIndex: TerrainSurfaceIndex;
}

function MiniatureCamp({ surfaceIndex }: MiniatureCampProps) {
  const smokeRef = useRef<THREE.Group>(null);
  const campLightRef = useRef<THREE.PointLight>(null);
  const windowMaterialRefs = useRef<THREE.MeshStandardMaterial[]>([]);
  const camp = useMemo(() => {
    const candidates: { angle: number; latitude: number }[] = [];
    for (let ring = 0; ring < 9; ring++) {
      const angleOffset = ring === 0 ? 0 : Math.ceil(ring / 2) * 0.17 * (ring % 2 ? 1 : -1);
      for (const latitude of [-0.4, -0.24, -0.08, 0.08, 0.24, 0.4]) {
        candidates.push({ angle: 1.18 + angleOffset, latitude });
      }
    }
    for (const candidate of candidates) {
      const radial = Math.sqrt(1 - candidate.latitude * candidate.latitude);
      const direction = new THREE.Vector3(
        Math.cos(candidate.angle) * radial,
        candidate.latitude,
        Math.sin(candidate.angle) * radial,
      ).normalize();
      // 0.12 rad covers the cabin footprint; lakes, ice, steep slopes and mountains
      // still invalidate every probe, while small natural terrain variation is allowed.
      const radius = sampleObjectRadius(surfaceIndex, direction, 12, 0.08);
      if (radius === null) continue;
      const surfaceRotation = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        direction,
      );
      const twist = new THREE.Quaternion().setFromAxisAngle(direction, 0.32);
      return {
          position: direction.clone().multiplyScalar(radius + 1.5),
        quaternion: twist.multiply(surfaceRotation),
      };
    }
    return null;
  }, [surfaceIndex]);

  useFrame(({ clock }) => {
    if (!smokeRef.current) return;
    smokeRef.current.children.forEach((child, index) => {
      const progress = (clock.elapsedTime * 0.12 + index / 3) % 1;
      child.position.y = 72 + progress * 58;
      child.position.x = 13 + progress * 13;
      child.scale.setScalar(0.65 + progress * 0.8);
      const material = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
      material.opacity = (1 - progress) * 0.22;
    });
    const firePulse = 0.88
      + Math.sin(clock.elapsedTime * 5.3) * 0.07
      + Math.sin(clock.elapsedTime * 8.7) * 0.05;
    if (campLightRef.current) campLightRef.current.intensity = 7 * firePulse;
    windowMaterialRefs.current.forEach((material) => {
      material.emissiveIntensity = 3.2 * firePulse;
    });
  });

  if (!camp) return null;
  return (
    <group
      name="entry-miniature-camp"
      position={camp.position}
      quaternion={camp.quaternion}
      scale={1.32 * ENTRY_OBJECT_SCALE_BOOST}
    >
      <mesh position={[0, 18, 0]} castShadow receiveShadow>
        <boxGeometry args={[52, 36, 42]} />
        <meshStandardMaterial color="#5c3928" roughness={0.86} />
      </mesh>
      <mesh position={[0, 48, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[39, 34, 4]} />
        <meshStandardMaterial color="#28313c" roughness={0.78} />
      </mesh>
      <mesh position={[0, 51, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[41, 8, 4]} />
        <meshStandardMaterial color="#eef7ff" roughness={0.94} />
      </mesh>
      <mesh position={[13, 65, -8]} castShadow>
        <boxGeometry args={[9, 30, 9]} />
        <meshStandardMaterial color="#3b4149" roughness={0.8} />
      </mesh>
      {[-14, 14].map((x) => (
        <mesh key={x} position={[x, 23, 21.2]}>
          <boxGeometry args={[11, 13, 1.4]} />
          <meshStandardMaterial
            ref={(material) => {
              if (material && !windowMaterialRefs.current.includes(material)) {
                windowMaterialRefs.current.push(material);
              }
            }}
            color="#ffd58a"
            emissive="#ff9f43"
            emissiveIntensity={3.2}
            toneMapped={false}
          />
        </mesh>
      ))}
      <mesh position={[0, 13, 21.5]}>
        <boxGeometry args={[11, 25, 1.8]} />
        <meshStandardMaterial color="#38261f" roughness={0.9} />
      </mesh>
      <pointLight
        ref={campLightRef}
        position={[0, 28, 35]}
        color="#ffad58"
        intensity={7}
        distance={190}
        decay={1.6}
      />
      {/* A sparse trail keeps the camp readable without turning it into a dense prop cluster. */}
      {[
        [-7, 4, 50], [6, 3, 61], [-5, 2, 73], [8, 1, 85], [-3, 0, 97],
      ].map(([x, rotation, z], index) => (
        <mesh key={`footprint-${index}`} position={[x, 0.65, z]} rotation={[0, rotation * 0.11, 0]} scale={[1.8, 0.3, 3.6]}>
          <sphereGeometry args={[1, 12, 8]} />
          <meshStandardMaterial color="#a9c6dc" roughness={1} />
        </mesh>
      ))}
      <group position={[-42, 5, 4]} rotation={[0, 0.18, 0]}>
        {[0, 1, 2].map((index) => (
          <mesh key={`log-${index}`} position={[0, index * 5, index % 2 === 0 ? 0 : 5]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[3.5, 3.5, 30, 10]} />
            <meshStandardMaterial color="#60402d" roughness={0.94} />
          </mesh>
        ))}
      </group>
      <group position={[43, 0, 3]}>
        {[-18, 0, 18].map((z) => (
          <mesh key={`post-${z}`} position={[0, 10, z]} castShadow>
            <boxGeometry args={[4, 20, 4]} />
            <meshStandardMaterial color="#6c4a34" roughness={0.96} />
          </mesh>
        ))}
        {[6, 14].map((y) => (
          <mesh key={`rail-${y}`} position={[0, y, 0]} castShadow>
            <boxGeometry args={[3, 3, 40]} />
            <meshStandardMaterial color="#6c4a34" roughness={0.96} />
          </mesh>
        ))}
      </group>
      <group ref={smokeRef}>
        {[0, 1, 2].map((index) => (
          <mesh key={index} position={[13, 72 + index * 18, -8]}>
            <icosahedronGeometry args={[7, 2]} />
            <meshBasicMaterial color="#dce7ef" transparent opacity={0.18} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function EntryMiniaturePlanet() {
  const camera = useThree((state) => state.camera);
  useLayoutEffect(() => {
    camera.layers.enable(VEGETATION_RENDER_LAYER);
    camera.layers.enable(WATER_DEPTH_EXCLUDED_LAYER);
  }, [camera]);

  const terrain = getCachedEntryTerrain();
  const terrainMaterial = useMemo(
    () => {
      const material = new TerrainBiomeMaterial({
        roughness: 1,
        metalness: 0,
        flatShading: false,
      });
      return material;
    },
    [],
  );
  const guaranteedForestTrees = useMemo(
    () => createGuaranteedIslandPlacements(terrain.surfaceIndex, 0, 170, 12100, 0.09),
    [terrain],
  );
  const guaranteedRockIsland = useMemo(
    () => createGuaranteedIslandPlacements(terrain.surfaceIndex, 1, 190, 12400, 0.11),
    [terrain],
  );
  const guaranteedShrubIsland = useMemo(
    () => createGuaranteedIslandPlacements(terrain.surfaceIndex, 2, 185, 12700, 0.075),
    [terrain],
  );
  const guaranteedDeadwoodIsland = useMemo(
    () => createGuaranteedIslandPlacements(
      terrain.surfaceIndex,
      2,
      105,
      13000,
      0.085,
      guaranteedShrubIsland,
    ),
    [terrain, guaranteedShrubIsland],
  );
  const guaranteedFbxIsland = useMemo(
    () => createGuaranteedIslandPlacements(terrain.surfaceIndex, 3, 58, 13300, 0.12),
    [terrain],
  );
  const trees = useMemo(
    () => createArtDirectedPlacements(terrain.surfaceIndex, [
      { angle: 0.42, latitude: 0.62, count: 18, angleSpread: 0.3, latitudeSpread: 0.2 },
      { angle: 0.7, latitude: 0.68, count: 21, angleSpread: 0.34, latitudeSpread: 0.19 },
      { angle: 0.94, latitude: 0.53, count: 16, angleSpread: 0.28, latitudeSpread: 0.18 },
      { angle: 1.12, latitude: 0.62, count: 13, angleSpread: 0.24, latitudeSpread: 0.16 },
      { angle: 2.88, latitude: 0.54, count: 17, angleSpread: 0.3, latitudeSpread: 0.19 },
      { angle: 3.16, latitude: 0.61, count: 20, angleSpread: 0.34, latitudeSpread: 0.2 },
      { angle: 3.42, latitude: 0.48, count: 15, angleSpread: 0.27, latitudeSpread: 0.17 },
      { angle: 3.58, latitude: 0.6, count: 13, angleSpread: 0.24, latitudeSpread: 0.16 },
      { angle: 5.08, latitude: 0.64, count: 18, angleSpread: 0.3, latitudeSpread: 0.18 },
      { angle: 5.38, latitude: 0.57, count: 17, angleSpread: 0.32, latitudeSpread: 0.18 },
      { angle: 5.62, latitude: 0.7, count: 15, angleSpread: 0.25, latitudeSpread: 0.16 },
      { angle: 5.78, latitude: 0.56, count: 13, angleSpread: 0.24, latitudeSpread: 0.16 },
      { angle: 1.9, latitude: 0.16, count: 15, angleSpread: 0.32, latitudeSpread: 0.18 },
      { angle: 2.2, latitude: 0.02, count: 14, angleSpread: 0.3, latitudeSpread: 0.17 },
      { angle: 4.88, latitude: -0.18, count: 15, angleSpread: 0.32, latitudeSpread: 0.18 },
      { angle: 5.18, latitude: -0.32, count: 14, angleSpread: 0.3, latitudeSpread: 0.17 },
      { angle: 1.86, latitude: -0.42, count: 14, angleSpread: 0.3, latitudeSpread: 0.17 },
      { angle: 2.16, latitude: -0.54, count: 13, angleSpread: 0.28, latitudeSpread: 0.16 },
      { angle: 0.22, latitude: -0.48, count: 14, angleSpread: 0.3, latitudeSpread: 0.17 },
      { angle: 0.72, latitude: -0.68, count: 12, angleSpread: 0.27, latitudeSpread: 0.14 },
      { angle: 2.92, latitude: -0.66, count: 13, angleSpread: 0.29, latitudeSpread: 0.15 },
      { angle: 3.54, latitude: -0.36, count: 14, angleSpread: 0.31, latitudeSpread: 0.17 },
      { angle: 4.18, latitude: -0.64, count: 12, angleSpread: 0.27, latitudeSpread: 0.14 },
      { angle: 5.86, latitude: -0.52, count: 13, angleSpread: 0.29, latitudeSpread: 0.15 },
      // Forest island: a denser tree arc sits behind the cabin clearing.
      { angle: 0.72, latitude: 0.38, count: 18, angleSpread: 0.22, latitudeSpread: 0.14 },
      { angle: 0.92, latitude: 0.5, count: 20, angleSpread: 0.23, latitudeSpread: 0.14 },
      { angle: 1.12, latitude: 0.58, count: 18, angleSpread: 0.22, latitudeSpread: 0.13 },
      { angle: 1.32, latitude: 0.55, count: 20, angleSpread: 0.23, latitudeSpread: 0.14 },
      { angle: 1.52, latitude: 0.42, count: 18, angleSpread: 0.22, latitudeSpread: 0.14 },
      ...createIslandFillClusters(1.18, 0.2, 14, 9100),
      ...createIslandFillClusters(5.88, -0.3, 11, 9400),
    ], 1200, 'avoid', [], 0, MAX_OBJECT_ELEVATION, TREE_CLUSTER_SPREAD, TREE_CLUSTER_DENSITY, 0.11),
    [terrain],
  );
  const bushes = useMemo(
    () => createArtDirectedPlacements(terrain.surfaceIndex, [
      { angle: 1.18, latitude: 0.36, count: 9, angleSpread: 0.3, latitudeSpread: 0.15 },
      { angle: 2.58, latitude: 0.34, count: 8, angleSpread: 0.28, latitudeSpread: 0.14 },
      { angle: 3.72, latitude: 0.3, count: 9, angleSpread: 0.3, latitudeSpread: 0.15 },
      { angle: 4.76, latitude: 0.4, count: 8, angleSpread: 0.28, latitudeSpread: 0.14 },
      { angle: 5.88, latitude: 0.38, count: 8, angleSpread: 0.26, latitudeSpread: 0.14 },
      { angle: 0.08, latitude: 0.32, count: 7, angleSpread: 0.24, latitudeSpread: 0.13 },
      { angle: 2.3, latitude: 0.3, count: 7, angleSpread: 0.24, latitudeSpread: 0.13 },
      { angle: 4.48, latitude: 0.32, count: 7, angleSpread: 0.24, latitudeSpread: 0.13 },
      { angle: 0.74, latitude: -0.28, count: 7, angleSpread: 0.25, latitudeSpread: 0.14 },
      { angle: 2.84, latitude: -0.34, count: 7, angleSpread: 0.25, latitudeSpread: 0.14 },
      { angle: 4.06, latitude: -0.3, count: 7, angleSpread: 0.25, latitudeSpread: 0.14 },
      { angle: 5.58, latitude: -0.26, count: 7, angleSpread: 0.25, latitudeSpread: 0.14 },
      // Shrub island signature clusters.
      { angle: 3.94, latitude: 0.18, count: 12, angleSpread: 0.22, latitudeSpread: 0.14 },
      { angle: 4.16, latitude: 0.38, count: 13, angleSpread: 0.23, latitudeSpread: 0.15 },
      { angle: 4.4, latitude: 0.5, count: 12, angleSpread: 0.22, latitudeSpread: 0.14 },
      { angle: 4.62, latitude: 0.32, count: 13, angleSpread: 0.23, latitudeSpread: 0.15 },
      { angle: 4.78, latitude: 0.1, count: 11, angleSpread: 0.21, latitudeSpread: 0.13 },
      ...createIslandFillClusters(4.34, 0.3, 12, 9700),
    ], 2500, 'avoid', [...trees, ...guaranteedForestTrees], 0.13),
    [terrain, trees, guaranteedForestTrees],
  );
  const woodlandDetails = useMemo(
    () => createArtDirectedPlacements(terrain.surfaceIndex, [
      { angle: 1.58, latitude: 0.24, count: 8, angleSpread: 0.3, latitudeSpread: 0.15 },
      { angle: 4.18, latitude: 0.22, count: 9, angleSpread: 0.32, latitudeSpread: 0.15 },
      { angle: 6.12, latitude: 0.2, count: 8, angleSpread: 0.28, latitudeSpread: 0.14 },
      { angle: 0.28, latitude: 0.12, count: 7, angleSpread: 0.24, latitudeSpread: 0.13 },
      { angle: 2.42, latitude: 0.14, count: 7, angleSpread: 0.24, latitudeSpread: 0.13 },
      { angle: 4.7, latitude: 0.12, count: 7, angleSpread: 0.24, latitudeSpread: 0.13 },
      { angle: 4.02, latitude: 0.04, count: 11, angleSpread: 0.22, latitudeSpread: 0.14 },
      { angle: 4.28, latitude: 0.22, count: 12, angleSpread: 0.23, latitudeSpread: 0.14 },
      { angle: 4.52, latitude: 0.4, count: 11, angleSpread: 0.22, latitudeSpread: 0.14 },
      { angle: 4.7, latitude: 0.2, count: 10, angleSpread: 0.21, latitudeSpread: 0.13 },
      ...createIslandFillClusters(4.34, 0.3, 10, 10100),
    ], 4700, 'avoid', bushes, 0.14),
    [terrain, bushes],
  );
  const establishedBiomes = useMemo(
    () => [...bushes, ...woodlandDetails],
    [bushes, woodlandDetails],
  );
  const gapDetails = useMemo(
    () => createArtDirectedPlacements(terrain.surfaceIndex, [
      { angle: 1.92, latitude: 0.02, count: 10, angleSpread: 0.32, latitudeSpread: 0.17 },
      { angle: 2.18, latitude: -0.08, count: 8, angleSpread: 0.27, latitudeSpread: 0.15 },
      { angle: 4.42, latitude: 0.02, count: 10, angleSpread: 0.32, latitudeSpread: 0.17 },
      { angle: 4.66, latitude: -0.1, count: 8, angleSpread: 0.27, latitudeSpread: 0.15 },
      { angle: 6.0, latitude: -0.02, count: 9, angleSpread: 0.3, latitudeSpread: 0.16 },
      { angle: 0.48, latitude: -0.12, count: 8, angleSpread: 0.26, latitudeSpread: 0.14 },
      { angle: 3.48, latitude: -0.08, count: 8, angleSpread: 0.26, latitudeSpread: 0.14 },
      { angle: 5.42, latitude: -0.14, count: 8, angleSpread: 0.26, latitudeSpread: 0.14 },
    ], 5900, 'avoid', establishedBiomes, 0.2),
    [terrain, establishedBiomes],
  );
  const rocks = useMemo(
    () => createArtDirectedPlacements(terrain.surfaceIndex, [
      { angle: 0.18, latitude: 0.05, count: 10, angleSpread: 0.2, latitudeSpread: 0.13 },
      { angle: 6.1, latitude: 0.15, count: 9, angleSpread: 0.2, latitudeSpread: 0.13 },
      { angle: 2.86, latitude: -0.2, count: 10, angleSpread: 0.2, latitudeSpread: 0.13 },
      { angle: 3.2, latitude: -0.15, count: 9, angleSpread: 0.2, latitudeSpread: 0.13 },
      { angle: 1.2, latitude: 0.25, count: 10, angleSpread: 0.2, latitudeSpread: 0.13 },
      { angle: 1.55, latitude: 0.3, count: 9, angleSpread: 0.2, latitudeSpread: 0.13 },
      { angle: 4.25, latitude: 0.15, count: 10, angleSpread: 0.2, latitudeSpread: 0.13 },
      { angle: 4.58, latitude: 0.22, count: 9, angleSpread: 0.2, latitudeSpread: 0.13 },
      { angle: 0.62, latitude: -0.55, count: 10, angleSpread: 0.2, latitudeSpread: 0.13 },
      { angle: 0.95, latitude: -0.6, count: 9, angleSpread: 0.2, latitudeSpread: 0.13 },
      { angle: 3.92, latitude: 0.48, count: 10, angleSpread: 0.2, latitudeSpread: 0.13 },
      { angle: 4.25, latitude: 0.52, count: 9, angleSpread: 0.2, latitudeSpread: 0.13 },
      { angle: 1.8, latitude: -0.86, count: 9, angleSpread: 0.22, latitudeSpread: 0.08 },
      { angle: 4.9, latitude: -0.86, count: 9, angleSpread: 0.22, latitudeSpread: 0.08 },
      // Rock island signature ridges.
      { angle: 2.34, latitude: -0.18, count: 14, angleSpread: 0.22, latitudeSpread: 0.14 },
      { angle: 2.56, latitude: -0.4, count: 15, angleSpread: 0.23, latitudeSpread: 0.15 },
      { angle: 2.8, latitude: -0.5, count: 14, angleSpread: 0.22, latitudeSpread: 0.14 },
      { angle: 3.04, latitude: -0.36, count: 15, angleSpread: 0.23, latitudeSpread: 0.15 },
      { angle: 3.22, latitude: -0.1, count: 13, angleSpread: 0.21, latitudeSpread: 0.13 },
      { angle: 2.42, latitude: 0.02, count: 14, angleSpread: 0.2, latitudeSpread: 0.12 },
      { angle: 2.66, latitude: -0.12, count: 16, angleSpread: 0.21, latitudeSpread: 0.13 },
      { angle: 2.92, latitude: -0.2, count: 16, angleSpread: 0.21, latitudeSpread: 0.13 },
      { angle: 3.16, latitude: -0.02, count: 14, angleSpread: 0.2, latitudeSpread: 0.12 },
      ...createIslandFillClusters(2.76, -0.24, 14, 10500),
    ], 3400, 'avoid', [
      ...trees,
      ...guaranteedForestTrees,
      ...bushes,
      ...guaranteedShrubIsland,
      ...woodlandDetails,
      ...guaranteedDeadwoodIsland,
    ], 0.19, MAX_ROCK_ELEVATION, CLUSTER_COMPRESSION, CLUSTER_DENSITY, 0.16),
    [
      terrain,
      trees,
      guaranteedForestTrees,
      bushes,
      guaranteedShrubIsland,
      woodlandDetails,
      guaranteedDeadwoodIsland,
    ],
  );
  const fbxDecor = useMemo<EntryFbxPlacement[]>(() => {
    const occupiedPlacements = trees.filter((placement) =>
      getEntryIslandIndex(placement.position) === 3);
    const placements = createArtDirectedPlacements(terrain.surfaceIndex, [
      { angle: 0.28, latitude: 0.42, count: 1, angleSpread: 0, latitudeSpread: 0 },
      { angle: 0.92, latitude: 0.16, count: 1, angleSpread: 0, latitudeSpread: 0 },
      { angle: 1.48, latitude: 0.48, count: 1, angleSpread: 0, latitudeSpread: 0 },
      { angle: 2.08, latitude: -0.34, count: 1, angleSpread: 0, latitudeSpread: 0 },
      { angle: 2.68, latitude: 0.3, count: 1, angleSpread: 0, latitudeSpread: 0 },
      { angle: 3.18, latitude: -0.08, count: 1, angleSpread: 0, latitudeSpread: 0 },
      { angle: 3.72, latitude: 0.44, count: 1, angleSpread: 0, latitudeSpread: 0 },
      { angle: 4.18, latitude: 0.12, count: 1, angleSpread: 0, latitudeSpread: 0 },
      { angle: 4.72, latitude: -0.38, count: 1, angleSpread: 0, latitudeSpread: 0 },
      { angle: 5.12, latitude: 0.34, count: 1, angleSpread: 0, latitudeSpread: 0 },
      { angle: 5.62, latitude: 0.02, count: 1, angleSpread: 0, latitudeSpread: 0 },
      { angle: 6.04, latitude: -0.22, count: 1, angleSpread: 0, latitudeSpread: 0 },
      // FBX island: reusable winter assets form its recognizable silhouette.
      { angle: 5.38, latitude: -0.18, count: 3, angleSpread: 0.16, latitudeSpread: 0.11 },
      { angle: 5.54, latitude: -0.42, count: 3, angleSpread: 0.16, latitudeSpread: 0.11 },
      { angle: 5.72, latitude: -0.56, count: 3, angleSpread: 0.16, latitudeSpread: 0.1 },
      { angle: 5.9, latitude: -0.38, count: 3, angleSpread: 0.16, latitudeSpread: 0.11 },
      { angle: 6.08, latitude: -0.52, count: 3, angleSpread: 0.16, latitudeSpread: 0.1 },
      { angle: 6.24, latitude: -0.26, count: 3, angleSpread: 0.16, latitudeSpread: 0.11 },
      { angle: 0.12, latitude: -0.46, count: 3, angleSpread: 0.16, latitudeSpread: 0.11 },
      { angle: 0.28, latitude: -0.2, count: 3, angleSpread: 0.16, latitudeSpread: 0.11 },
    ], 8100, 'avoid', occupiedPlacements, 0.14, MAX_OBJECT_ELEVATION, 1, 1, 0.13);

    return placements.map((placement, index) => {
      const modelIndex = FBX_MODEL_SEQUENCE[index % FBX_MODEL_SEQUENCE.length] ?? 0;
      return {
        id: `fbx-${placement.id}`,
        modelIndex,
        position: placement.position,
        normal: placement.normal,
        height: getEntryFbxHeight(modelIndex),
        rotation: placement.variantRandom * Math.PI * 2,
      };
    });
  }, [terrain, trees]);
  const guaranteedFbxDecor = useMemo<EntryFbxPlacement[]>(() =>
    guaranteedFbxIsland.map((placement, index) => {
      const modelIndex = FBX_MODEL_SEQUENCE[index % FBX_MODEL_SEQUENCE.length] ?? 0;
      return {
        id: `guaranteed-fbx-${placement.id}`,
        modelIndex,
        position: placement.position,
        normal: placement.normal,
        height: getEntryFbxHeight(modelIndex),
        rotation: placement.variantRandom * Math.PI * 2,
      };
    }), [guaranteedFbxIsland]);
  const visibleTreePlacements = useMemo(() => {
    const occupiedOutsideForest = [
      ...rocks,
      ...guaranteedRockIsland,
      ...bushes,
      ...guaranteedShrubIsland,
      ...woodlandDetails,
      ...guaranteedDeadwoodIsland,
      ...fbxDecor,
      ...guaranteedFbxDecor,
    ];
    const direction = new THREE.Vector3();
    return trees.filter((placement) => {
      const island = getEntryIslandIndex(placement.position);
      if (island === 0) return true;
      const sparseThreshold = island === 1 ? 0.12 : island === 2 ? 0.24 : 0.28;
      if (placement.variantRandom >= sparseThreshold) return false;
      direction.set(...placement.position).normalize();
      return !overlapsPlacementRegion(direction, occupiedOutsideForest, 0.105);
    });
  }, [
    trees,
    rocks,
    guaranteedRockIsland,
    bushes,
    guaranteedShrubIsland,
    woodlandDetails,
    guaranteedDeadwoodIsland,
    fbxDecor,
    guaranteedFbxDecor,
  ]);
  useEffect(() => () => {
    terrainMaterial.dispose();
  }, [terrainMaterial]);

  return (
    <group name="entry-miniature-planet">
      {terrain.chunks.map((chunk, index) => (
        <mesh
          key={`terrain-${index}`}
          geometry={chunk}
          material={terrainMaterial}
          castShadow
          receiveShadow
        />
      ))}
      <IcePlateRenderer chunks={terrain.chunks} physics={false} subtle />
      <group name="entry-miniature-water" scale={MINIATURE_WATER_SCALE}>
        <WaterRenderer physics={false} />
      </group>
      {MINIATURE_BROADLEAF_PRESETS.map((preset, presetIndex) => (
        <ReferenceBroadleafBatch
          key={preset.key}
          preset={{ ...preset, scale: preset.scale * TREE_SCALE }}
          colliders={false}
          instances={[...visibleTreePlacements, ...guaranteedForestTrees].filter((instance) => {
            const island = getEntryIslandIndex(instance.position);
            const belongsToPreset = instance.clusterIndex % 3 === presetIndex;
            return belongsToPreset
              && isOutsideForestCampClearing(instance.position)
              && (island !== 0 || isInsideEntryIslandCore(instance.position, 0, 0.12));
          })}
        />
      ))}
      <ConiferBatch
        preset={{
          ...CONIFER_PRESETS[0],
          scale: CONIFER_PRESETS[0].scale * CONIFER_SCALE,
        }}
        instances={[...visibleTreePlacements, ...guaranteedForestTrees].filter((instance) => {
          const island = getEntryIslandIndex(instance.position);
          return instance.clusterIndex % 3 === 2
            && isOutsideForestCampClearing(instance.position)
            && (island !== 0 || isInsideEntryIslandCore(instance.position, 0, 0.12));
        })}
        colliders={false}
      />
      {MINIATURE_BUSH_PRESETS.map((preset, presetIndex) => (
        <BushBatch
          key={preset.key}
          preset={{ ...preset, scale: preset.scale * BUSH_SCALE * ENTRY_OBJECT_SCALE_BOOST }}
          instances={[...bushes, ...guaranteedShrubIsland].filter(
            (instance) => {
              const island = getEntryIslandIndex(instance.position);
              return instance.clusterIndex % MINIATURE_BUSH_PRESETS.length === presetIndex
                && isOutsideForestCampClearing(instance.position)
                && (island === 2 || (island === 0 && instance.variantRandom < 0.2));
            },
          )}
        />
      ))}
      {DEADWOOD_PRESETS.map((preset, presetIndex) => (
        <DeadwoodBatch
          key={preset.key}
          preset={{ ...preset, scale: preset.scale * DEADWOOD_SCALE }}
          colliders={false}
          instances={[...woodlandDetails, ...guaranteedDeadwoodIsland].filter(
            (instance) => instance.clusterIndex % DEADWOOD_PRESETS.length === presetIndex
              && getEntryIslandIndex(instance.position) === 2,
          )}
        />
      ))}
      {MINIATURE_BUSH_PRESETS.map((preset, presetIndex) => (
        <BushBatch
          key={`gap-${preset.key}`}
          preset={{ ...preset, scale: preset.scale * BUSH_SCALE * ENTRY_OBJECT_SCALE_BOOST }}
          instances={gapDetails.filter(
            (instance) => instance.clusterIndex % MINIATURE_BUSH_PRESETS.length === presetIndex
              && getEntryIslandIndex(instance.position) === 2,
          )}
        />
      ))}
      {MINIATURE_ROCK_PRESETS.map((preset, presetIndex) => (
        <RockBatch
          key={preset.key}
          preset={{
            ...preset,
            scale: preset.scale
              * (ROCK_SCALE_MULTIPLIERS[presetIndex] ?? 4)
              * (
                preset.key === 'rock-spire'
                || preset.key === 'rock-glacial'
                || preset.key === 'rock-glacial-massif'
                  ? 1
                  : ENTRY_OBJECT_SCALE_BOOST
              ),
          }}
          instances={[...rocks, ...guaranteedRockIsland].filter(
            (instance) => getEntryIslandIndex(instance.position) === 1
              && isInsideEntryIslandCore(instance.position, 1, 0.08)
              && ROCK_VARIANT_SEQUENCE[
              instance.clusterIndex % ROCK_VARIANT_SEQUENCE.length
            ] === presetIndex,
          )}
          colliders={false}
        />
      ))}
      <MiniatureCamp surfaceIndex={terrain.surfaceIndex} />
      <EntryFbxDecor
        placements={[
          ...fbxDecor.filter((placement) => getEntryIslandIndex(placement.position) === 3),
          ...guaranteedFbxDecor,
        ]}
      />
    </group>
  );
}

export default memo(EntryMiniaturePlanet);
