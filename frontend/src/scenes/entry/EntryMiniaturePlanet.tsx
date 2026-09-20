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
import Geometry from '@/features/planet/Geometry';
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
const MINIATURE_CORE_RADIUS = RADIUS * 0.86;
// Keep a visible depth gap between the water and shoreline. The previous
// 0.05-unit separation flickered at lobby-camera distances.
const MINIATURE_WATER_RADIUS = MINIATURE_CORE_RADIUS + 0.45;
const SOURCE_WATER_RADIUS = RADIUS + planetSettings.seaLevel;
const MINIATURE_WATER_SCALE = MINIATURE_WATER_RADIUS / SOURCE_WATER_RADIUS;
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
const TREE_SCALE = 5.75;
const CONIFER_SCALE = 6.15;
const BUSH_SCALE = 6.65;
const DEADWOOD_SCALE = 7.25;
const CLUSTER_COMPRESSION = 2.35;
const CLUSTER_DENSITY = 0.32;
const MIN_CLUSTER_OBJECT_SEPARATION_ANGLE = 0.14;
const MIN_CLUSTER_TO_CLUSTER_SEPARATION_ANGLE = 0.18;
const MAX_OBJECT_ELEVATION = 12;
const MAX_ROCK_ELEVATION = 12;
const MIN_OBJECT_SURFACE_ALIGNMENT = 0.82;
const ROCK_MOUNTAIN_CLEARANCE_ANGLE = 0.18;
// Rocks are supporting landforms on the miniature, rather than a field of
// identical monuments.  The sequence keeps large silhouettes uncommon.
const ROCK_SCALE_MULTIPLIERS = [3.15, 2.75, 3.4, 3.05] as const;
const ROCK_VARIANT_SEQUENCE = [1, 0, 1, 2, 1, 3, 0, 1, 2, 1, 3, 1] as const;
const FBX_MODEL_SEQUENCE = [0, 3, 1, 3, 2, 3, 0, 4, 1, 3, 2, 3] as const;
const FBX_MODEL_HEIGHTS = [32.25, 15, 35.25, 24, 34] as const;
const getEntryFbxHeight = (modelIndex: number) =>
  (FBX_MODEL_HEIGHTS[modelIndex] ?? 36)
  * (modelIndex <= 2 ? 1 : ENTRY_OBJECT_SCALE_BOOST);
function createIslandCenter(angle: number, latitude: number) {
  const radial = Math.sqrt(1 - latitude * latitude);
  return new THREE.Vector3(
    Math.cos(angle) * radial,
    latitude,
    Math.sin(angle) * radial,
  ).normalize();
}

const FOREST_CAMP_DIRECTION = createIslandCenter(1.18, -0.4);
const ENTRY_OCEAN_CENTER = createIslandCenter(2.42, -0.06);
// Keep only the immediate cabin yard open. The previous radius cleared most of
// the camera-facing island and made full-size vegetation look like tiny specks.
const FOREST_CAMP_CLEARING_ANGLE = 0.3;

function isOutsideForestCampClearing(position: readonly [number, number, number]) {
  const inverseLength = 1 / Math.max(0.0001, Math.hypot(...position));
  const alignment = position[0] * inverseLength * FOREST_CAMP_DIRECTION.x
    + position[1] * inverseLength * FOREST_CAMP_DIRECTION.y
    + position[2] * inverseLength * FOREST_CAMP_DIRECTION.z;
  return alignment < Math.cos(FOREST_CAMP_CLEARING_ANGLE);
}

function random01(seed: number) {
  const value = Math.sin(seed * 91.733) * 43758.5453;
  return value - Math.floor(value);
}

function getEntryOceanInfluence(direction: THREE.Vector3) {
  // A single broad basin with multi-scale boundary variation reads as a sea,
  // while remaining far enough from the cabin continent to preserve its stage.
  const coastlineNoise = Math.sin(direction.x * 7.3 + direction.z * 5.1) * 0.055
    + Math.sin(direction.y * 13.7 - direction.x * 4.9) * 0.032
    + Math.sin((direction.x - direction.z) * 21.3) * 0.014;
  const basinSignal = direction.dot(ENTRY_OCEAN_CENTER) + coastlineNoise;
  return THREE.MathUtils.smoothstep(basinSignal, 0.47, 0.64);
}

function createEntryTerrain() {
  // Reuse the authored gameplay terrain, but always work on deep geometry
  // clones. Entry can compress and recolor them without mutating Geometry's
  // static cache or anything mounted by the actual Planet scene.
  const sourceChunks = new Geometry().snowyPlanetGeometry;
  const direction = new THREE.Vector3();
  const chunks = sourceChunks.map((source) => {
    const clone = source.clone();
    const position = clone.getAttribute('position') as THREE.BufferAttribute;
    const weights = clone.getAttribute(BIOME_WEIGHTS_ATTRIBUTE) as THREE.BufferAttribute;
    const biomeIds = clone.getAttribute(BIOME_ATTRIBUTE) as THREE.BufferAttribute;
    for (let index = 0; index < position.count; index++) {
      direction.fromBufferAttribute(position, index);
      const sourceElevation = direction.length() - RADIUS;
      direction.normalize();

      // Preserve the exact mountain directions and profiles from Planet while
      // compressing their relief to a readable miniature scale. Original
      // underwater vertices remain just below the Entry waterline so the same
      // lakes and frozen shores appear without deep miniature craters.
      let miniatureElevation = sourceElevation <= planetSettings.seaLevel
        ? 0.22 + (sourceElevation - planetSettings.seaLevel) * 0.1
        : 4 + sourceElevation * 0.38;
      const ocean = getEntryOceanInfluence(direction);
      // Flatten the inner basin below the water sphere and retain a broad,
      // smooth coastal shelf. This creates one continuous ocean, not channels.
      miniatureElevation = THREE.MathUtils.lerp(miniatureElevation, -0.35, ocean);
      direction.multiplyScalar(MINIATURE_CORE_RADIUS + miniatureElevation);
      position.setXYZ(index, direction.x, direction.y, direction.z);

      if (ocean > 0.015) {
        const snow = weights.getX(index) * (1 - ocean);
        const rock = weights.getY(index) * (1 - ocean);
        const ice = Math.max(weights.getZ(index), ocean * (1 - ocean) * 0.58);
        const underwater = Math.max(weights.getW(index), ocean);
        const total = Math.max(0.0001, snow + rock + ice + underwater);
        weights.setXYZW(index, snow / total, rock / total, ice / total, underwater / total);
        biomeIds.setX(index, getDominantBiomeId(
          snow / total,
          rock / total,
          ice / total,
          underwater / total,
        ));
      }
    }

    position.needsUpdate = true;
    weights.needsUpdate = true;
    biomeIds.needsUpdate = true;
    clone.computeVertexNormals();
    clone.computeBoundingBox();
    clone.computeBoundingSphere();
    return clone;
  });

  return {
    chunks,
    surfaceIndex: new TerrainSurfaceIndex(chunks),
  };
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

const artDirectedPlacementCache = new Map<number, ClusteredPlacement[]>();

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

function MiniatureIceCrystalClusters({ placements }: { placements: readonly ClusteredPlacement[] }) {
  const crystals = useMemo(() => placements
    .filter((_, index) => index % 11 === 0)
    .slice(0, 10)
    .map((placement) => {
      const normal = new THREE.Vector3(...placement.normal).normalize();
      const quaternion = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        normal,
      );
      return { placement, quaternion };
    }), [placements]);

  return (
    <group name="entry-miniature-ice-crystals">
      {crystals.map(({ placement, quaternion }) => {
        const height = 14 + placement.random * 12;
        return (
          <group key={`ice-crystal-${placement.id}`} position={placement.position} quaternion={quaternion}>
            <mesh position={[0, height * 0.48, 0]} rotation={[0.04, placement.variantRandom * Math.PI, 0.08]} castShadow>
              <coneGeometry args={[2.5, height, 5]} />
              {/* Transmission copies the menu framebuffer into a BGRA8 texture,
                  but WebGPU renders the source as RGBA16F. */}
              <meshPhysicalMaterial color="#bfe9ef" roughness={0.34} metalness={0}
                clearcoat={0.22} />
            </mesh>
            <mesh position={[4.2, height * 0.29, 1.5]} rotation={[-0.12, 0.5, -0.24]} castShadow>
              <coneGeometry args={[1.7, height * 0.62, 5]} />
              <meshPhysicalMaterial color="#d9f3f4" roughness={0.4} metalness={0} />
            </mesh>
            <mesh position={[-3.4, height * 0.23, -1.8]} rotation={[0.18, -0.35, 0.28]} castShadow>
              <coneGeometry args={[1.35, height * 0.48, 5]} />
              <meshPhysicalMaterial color="#9ed9e4" roughness={0.42} metalness={0} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function MiniatureSnowMounds({ placements }: { placements: readonly ClusteredPlacement[] }) {
  return (
    <group name="entry-miniature-snow-mounds">
      {placements.map((placement) => {
        const normal = new THREE.Vector3(...placement.normal).normalize();
        const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
        const scale = 1.15 + placement.random * 0.65;
        return (
          <group key={`snow-mound-${placement.id}`} position={placement.position} quaternion={quaternion}
            rotation={[0, placement.variantRandom * Math.PI * 2, 0]} scale={scale}>
            <mesh position={[0, 1.8, 0]} scale={[12, 3.4, 7.5]} receiveShadow castShadow>
              <icosahedronGeometry args={[1, 2]} />
              <meshStandardMaterial color="#e8f2f4" roughness={0.98} />
            </mesh>
            <mesh position={[8, 1.1, 2.5]} scale={[7, 2.1, 4.6]} receiveShadow castShadow>
              <icosahedronGeometry args={[1, 2]} />
              <meshStandardMaterial color="#f3f7f7" roughness={1} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function MiniatureCairns({ placements }: { placements: readonly ClusteredPlacement[] }) {
  return (
    <group name="entry-miniature-cairns">
      {placements.map((placement) => {
        const normal = new THREE.Vector3(...placement.normal).normalize();
        const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
        const scale = 1.08 + placement.random * 0.46;
        return (
          <group key={`cairn-${placement.id}`} position={placement.position} quaternion={quaternion}
            rotation={[0, placement.variantRandom * Math.PI * 2, 0]} scale={scale}>
            {[
              [0, 2.2, 0, 5.4, 2.2, 4.5],
              [0.5, 5.2, -0.3, 4.1, 1.8, 3.5],
              [-0.35, 7.7, 0.2, 2.8, 1.35, 2.5],
            ].map(([x, y, z, sx, sy, sz], index) => (
              <mesh key={index} position={[x, y, z]} scale={[sx, sy, sz]} castShadow receiveShadow>
                <icosahedronGeometry args={[1, 1]} />
                <meshStandardMaterial color={index === 2 ? '#8795a0' : '#657480'} roughness={0.94} />
              </mesh>
            ))}
            <mesh position={[0, 3.9, 0]} scale={[5.6, 0.7, 4.8]}>
              <icosahedronGeometry args={[1, 1]} />
              <meshStandardMaterial color="#e5eff1" roughness={1} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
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
          // Sink the stone foundation into the sampled terrain. The cabin's
          // meshes start at local Y=0, so a positive lift made the whole model float.
          position: direction.clone().multiplyScalar(radius - 1.15),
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
      {/* Layered timber siding keeps the cabin readable at miniature scale. */}
      {[5, 12, 19, 26, 33].map((y) => (
        <group key={`timber-row-${y}`}>
          <mesh position={[0, y, 21.2]} castShadow>
            <boxGeometry args={[54, 2.1, 2.2]} />
            <meshStandardMaterial color="#76503a" roughness={0.94} />
          </mesh>
          <mesh position={[0, y, -21.2]} castShadow>
            <boxGeometry args={[54, 2.1, 2.2]} />
            <meshStandardMaterial color="#4d3025" roughness={0.96} />
          </mesh>
        </group>
      ))}
      {[[-26, -21], [26, -21], [-26, 21], [26, 21]].map(([x, z]) => (
        <mesh key={`corner-${x}-${z}`} position={[x, 19, z]} castShadow>
          <boxGeometry args={[4.4, 40, 4.4]} />
          <meshStandardMaterial color="#3d281f" roughness={0.92} />
        </mesh>
      ))}
      {[-19, -7, 7, 19].map((x, index) => (
        <mesh key={`foundation-${x}`} position={[x, 1.8, index % 2 ? -13 : 13]}
          scale={[7, 3.2, 8]} castShadow receiveShadow>
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial color="#68727a" roughness={0.98} />
        </mesh>
      ))}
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
      <mesh position={[13, 80.5, -8]} castShadow>
        <boxGeometry args={[13, 4, 13]} />
        <meshStandardMaterial color="#252c33" roughness={0.82} />
      </mesh>
      {[-14, 14].map((x) => (
        <group key={x}>
          <mesh position={[x, 23, 21.45]}>
            <boxGeometry args={[12.5, 14.5, 1.5]} />
            <meshStandardMaterial color="#30241f" roughness={0.9} />
          </mesh>
          <mesh position={[x, 23, 22.25]}>
            <boxGeometry args={[9.5, 11.5, 0.8]} />
            <meshStandardMaterial
              ref={(material) => {
                if (material && !windowMaterialRefs.current.includes(material)) {
                  windowMaterialRefs.current.push(material);
                }
              }}
              color="#ffd58a" emissive="#ff9f43" emissiveIntensity={3.2} toneMapped={false}
            />
          </mesh>
          <mesh position={[x, 23, 22.8]}><boxGeometry args={[1.2, 12.5, 0.9]} /><meshStandardMaterial color="#493127" /></mesh>
          <mesh position={[x, 23, 22.8]}><boxGeometry args={[10.5, 1.2, 0.9]} /><meshStandardMaterial color="#493127" /></mesh>
        </group>
      ))}
      <mesh position={[0, 13, 21.5]}>
        <boxGeometry args={[11, 25, 1.8]} />
        <meshStandardMaterial color="#38261f" roughness={0.9} />
      </mesh>
      <mesh position={[0, 13.5, 22.7]}>
        <boxGeometry args={[15, 29, 1.6]} />
        <meshStandardMaterial color="#2f211c" roughness={0.92} />
      </mesh>
      <mesh position={[0, 13, 23.65]}>
        <boxGeometry args={[10.5, 25, 1.2]} />
        <meshStandardMaterial color="#513426" roughness={0.94} />
      </mesh>
      <mesh position={[3.2, 13, 24.4]}>
        <sphereGeometry args={[0.9, 10, 8]} />
        <meshStandardMaterial color="#d2a95e" metalness={0.5} roughness={0.42} />
      </mesh>
      {[0, 1, 2].map((step) => (
        <group key={`porch-step-${step}`}>
          <mesh position={[0, 2.2 - step * 0.7, 25.5 + step * 4.2]} castShadow receiveShadow>
            <boxGeometry args={[20 - step * 2.5, 3, 7]} />
            <meshStandardMaterial color="#72503b" roughness={0.96} />
          </mesh>
          <mesh position={[0, 3.82 - step * 0.7, 25.5 + step * 4.2]} receiveShadow>
            <boxGeometry args={[19.2 - step * 2.5, 0.3, 6.4]} />
            <meshStandardMaterial color="#e4eef1" roughness={0.98} />
          </mesh>
        </group>
      ))}
      <pointLight
        ref={campLightRef}
        position={[0, 28, 35]}
        color="#ffad58"
        intensity={7}
        distance={190}
        decay={1.6}
      />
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
  // A few deliberate silhouettes read better than hundreds of evenly packed
  // props on a planet this small. Each cluster corresponds to a landmark in
  // the reference composition: cabin grove, pond rim, paddock and underside.
  const trees = useMemo(() => createArtDirectedPlacements(terrain.surfaceIndex, [
    { angle: 0.78, latitude: 0.5, count: 18, angleSpread: 0.2, latitudeSpread: 0.15 },
    { angle: 1.5, latitude: 0.48, count: 18, angleSpread: 0.2, latitudeSpread: 0.15 },
    { angle: 2.2, latitude: -0.08, count: 12, angleSpread: 0.18, latitudeSpread: 0.14 },
    { angle: 3.08, latitude: -0.12, count: 10, angleSpread: 0.18, latitudeSpread: 0.13 },
    { angle: 5.3, latitude: -0.18, count: 14, angleSpread: 0.2, latitudeSpread: 0.14 },
    { angle: 0.18, latitude: -0.52, count: 12, angleSpread: 0.22, latitudeSpread: 0.12 },
    { angle: 2.92, latitude: -0.68, count: 10, angleSpread: 0.2, latitudeSpread: 0.1 },
    { angle: 4.9, latitude: -0.7, count: 10, angleSpread: 0.2, latitudeSpread: 0.1 },
  ], 20100, 'avoid', [], 0, MAX_OBJECT_ELEVATION, 1.35, 0.62, 0.1), [terrain]);

  const bushes = useMemo(() => createArtDirectedPlacements(terrain.surfaceIndex, [
    { angle: 2.18, latitude: -0.34, count: 12, angleSpread: 0.24, latitudeSpread: 0.15 },
    { angle: 3.18, latitude: -0.38, count: 10, angleSpread: 0.22, latitudeSpread: 0.14 },
    { angle: 5.28, latitude: -0.4, count: 12, angleSpread: 0.23, latitudeSpread: 0.15 },
    { angle: 0.18, latitude: -0.28, count: 9, angleSpread: 0.2, latitudeSpread: 0.13 },
  ], 20300, 'avoid', trees, 0.12, MAX_OBJECT_ELEVATION, 1.2, 0.68, 0.08), [terrain, trees]);

  const rocks = useMemo(() => createArtDirectedPlacements(terrain.surfaceIndex, [
    { angle: 2.62, latitude: -0.2, count: 18, angleSpread: 0.42, latitudeSpread: 0.27 },
    { angle: 4.28, latitude: 0.26, count: 15, angleSpread: 0.3, latitudeSpread: 0.2 },
    { angle: 5.92, latitude: -0.12, count: 12, angleSpread: 0.26, latitudeSpread: 0.18 },
    { angle: 3.86, latitude: -0.62, count: 10, angleSpread: 0.24, latitudeSpread: 0.13 },
  ], 20500, 'avoid', [...trees, ...bushes], 0.11, MAX_ROCK_ELEVATION, 1.25, 0.72, 0.1), [terrain, trees, bushes]);

  const deadwood = useMemo(() => createArtDirectedPlacements(terrain.surfaceIndex, [
    { angle: 2.08, latitude: 0.02, count: 7, angleSpread: 0.22, latitudeSpread: 0.14 },
    { angle: 5.18, latitude: -0.08, count: 7, angleSpread: 0.22, latitudeSpread: 0.14 },
  ], 20700, 'avoid', [...trees, ...bushes], 0.1, MAX_OBJECT_ELEVATION, 1.1, 0.65, 0.08), [terrain, trees, bushes]);

  const fbxDecor = useMemo<EntryFbxPlacement[]>(() => createArtDirectedPlacements(
    terrain.surfaceIndex,
    [
      { angle: 2.12, latitude: 0.2, count: 4, angleSpread: 0.16, latitudeSpread: 0.12 },
      { angle: 3.38, latitude: 0.3, count: 3, angleSpread: 0.16, latitudeSpread: 0.12 },
      { angle: 5.16, latitude: 0.08, count: 4, angleSpread: 0.16, latitudeSpread: 0.12 },
      { angle: 6.02, latitude: -0.48, count: 3, angleSpread: 0.15, latitudeSpread: 0.1 },
    ],
    20900,
    'avoid',
    [...trees, ...rocks],
    0.13,
    MAX_OBJECT_ELEVATION,
    1,
    0.7,
    0.11,
  ).map((placement, index) => {
    const modelIndex = FBX_MODEL_SEQUENCE[index % FBX_MODEL_SEQUENCE.length] ?? 0;
    return {
      id: `diorama-fbx-${placement.id}`,
      modelIndex,
      position: placement.position,
      normal: placement.normal,
      // EntryFbxDecor derives one scalar from this height, so this enlarges
      // width and depth together instead of stretching only the Y axis.
      height: getEntryFbxHeight(modelIndex) * 1.08,
      rotation: placement.variantRandom * Math.PI * 2,
    };
  }), [terrain, trees, rocks]);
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
        <WaterRenderer physics={false} animated={false} />
      </group>
      {MINIATURE_BROADLEAF_PRESETS.map((preset, presetIndex) => (
        <ReferenceBroadleafBatch
          key={preset.key}
          preset={{
            ...preset,
            scale: preset.scale * TREE_SCALE,
            geometry: {
              ...preset.geometry,
              heightScale: preset.geometry.heightScale * 1.06,
              canopyHorizontalScale: preset.geometry.canopyHorizontalScale * 1.28,
              canopyVerticalScale: preset.geometry.canopyVerticalScale * 1.1,
              trunkRadiusScale: preset.geometry.trunkRadiusScale * 1.18,
            },
          }}
          colliders={false}
          instances={trees.filter((instance) =>
            instance.clusterIndex % 3 === presetIndex
            && isOutsideForestCampClearing(instance.position))}
        />
      ))}
      <ConiferBatch
        preset={{
          ...CONIFER_PRESETS[0],
          scale: CONIFER_PRESETS[0].scale * CONIFER_SCALE,
        }}
        instances={trees.filter((instance) => instance.clusterIndex % 3 === 2
          && isOutsideForestCampClearing(instance.position))}
        colliders={false}
      />
      {MINIATURE_BUSH_PRESETS.map((preset, presetIndex) => (
        <BushBatch
          key={preset.key}
          preset={{
            ...preset,
            scale: preset.scale * BUSH_SCALE * ENTRY_OBJECT_SCALE_BOOST,
            geometry: {
              ...preset.geometry,
              width: preset.geometry.width * 1.2,
              height: preset.geometry.height * 1.06,
            },
          }}
          instances={bushes.filter((instance) =>
            instance.clusterIndex % MINIATURE_BUSH_PRESETS.length === presetIndex)}
        />
      ))}
      {DEADWOOD_PRESETS.map((preset, presetIndex) => (
        <DeadwoodBatch
          key={preset.key}
          preset={{ ...preset, scale: preset.scale * DEADWOOD_SCALE }}
          colliders={false}
          instances={deadwood.filter((instance) =>
            instance.clusterIndex % DEADWOOD_PRESETS.length === presetIndex)}
        />
      ))}
      {MINIATURE_ROCK_PRESETS.map((preset, presetIndex) => (
        <RockBatch
          key={preset.key}
          preset={{
            ...preset,
            geometry: {
              ...preset.geometry,
              width: preset.geometry.width * 1.18,
              height: preset.geometry.height * 1.06,
              depth: preset.geometry.depth * 1.18,
            },
            scale: preset.scale
              * (ROCK_SCALE_MULTIPLIERS[presetIndex] ?? 4)
              * ENTRY_OBJECT_SCALE_BOOST,
          }}
          instances={rocks.filter((instance) => ROCK_VARIANT_SEQUENCE[
            instance.clusterIndex % ROCK_VARIANT_SEQUENCE.length
          ] === presetIndex)}
          colliders={false}
        />
      ))}
      <MiniatureIceCrystalClusters placements={rocks} />
      <MiniatureSnowMounds placements={bushes.filter((_, index) => index % 5 === 0)} />
      <MiniatureCairns placements={rocks.filter((_, index) => index % 7 === 0)} />
      <MiniatureCamp surfaceIndex={terrain.surfaceIndex} />
      <EntryFbxDecor placements={fbxDecor} />
    </group>
  );
}

export default memo(EntryMiniaturePlanet);
