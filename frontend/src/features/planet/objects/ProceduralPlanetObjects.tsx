import { memo, useMemo, type ComponentType } from 'react';
import * as THREE from 'three';
import { BiomeId } from '@/features/biome';
import { ReferenceBroadleafBatch } from './tree/rendering/ReferenceBroadleafBatch';
import {
  BROADLEAF_PRESETS,
  findBroadleafPreset,
} from './tree/config/broadleafPresets';
import { ConiferBatch } from './tree/rendering/ConiferBatch';
import {
  CONIFER_PRESETS,
  findConiferPreset,
} from './tree/config/coniferPresets';
import { DeadTreeBatch } from './tree/rendering/DeadTreeBatch';
import {
  DEAD_TREE_PRESETS,
  findDeadTreePreset,
} from './tree/config/deadTreePresets';
import { DeadwoodBatch } from './tree/rendering/DeadwoodBatch';
import {
  DEADWOOD_PRESETS,
  findDeadwoodPreset,
} from './tree/config/deadwoodPresets';
import { BushBatch } from './bush/rendering/BushBatch';
import {
  BUSH_PRESETS,
  findBushPreset,
} from './bush/config/bushPresets';
import { RockBatch } from './rock/rendering/RockBatch';
import {
  ROCK_PRESETS,
  findRockPreset,
} from './rock/config/rockPresets';
import Geometry from '@/features/planet/Geometry';
import { planetSettings } from '@/features/planet/constants';
import {
  createPlanetObjectPlacements,
  getCachedPlanetObjectPlacements,
  type PlanetObjectPlacement,
  type PlanetPlacementOptions,
} from './proceduralPlacement';

export interface ProceduralObjectDefinition {
  readonly key: string;
  readonly weight: number;
  readonly variants?: readonly ProceduralObjectVariant[];
  readonly renderBatch: ComponentType<ProceduralObjectBatchProps>;
}

export interface ProceduralObjectVariant {
  readonly key: string;
  readonly weight: number;
}

export interface ProceduralObjectInstance extends PlanetObjectPlacement {
  readonly variantKey?: string;
  readonly scaleMultiplier?: number;
}

export interface ProceduralObjectBatchProps {
  readonly placements: readonly ProceduralObjectInstance[];
  readonly scaleMultiplier?: number;
  readonly colliders?: boolean;
}

export interface ProceduralPlanetObjectsProps {
  terrain?: readonly THREE.BufferGeometry[];
  terrainCacheKey?: string;
  allowedBiomes?: readonly BiomeId[];
  sampleCount?: number;
  seed?: number;
  placementChance?: number;
  biomePlacementChances?: Partial<Record<BiomeId, number>>;
  objects?: readonly ProceduralObjectDefinition[];
  treeScaleMultiplier?: number;
  treeDensity?: number;
  treeClusterStrength?: number;
  treeVariantMix?: 'default' | 'miniature';
  bushScaleMultiplier?: number;
  bushDensity?: number;
  rockScaleMultiplier?: number;
  rockDensity?: number;
  objectZoneStrength?: number;
  colliders?: boolean;
}

const TREE_VARIANTS = [
  ...BROADLEAF_PRESETS.map(({ key, weight }) => ({ key, weight })),
  ...CONIFER_PRESETS.map(({ key, weight }) => ({ key, weight })),
  ...DEAD_TREE_PRESETS.map(({ key, weight }) => ({ key, weight })),
  ...DEADWOOD_PRESETS.map(({ key, weight }) => ({ key, weight })),
] satisfies readonly ProceduralObjectVariant[];

const MINIATURE_TREE_VARIANTS = [
  { key: 'broadleaf-balanced', weight: 5 },
  { key: 'broadleaf-wide', weight: 5 },
  { key: 'broadleaf-tall', weight: 3 },
  { key: 'broadleaf-young', weight: 4 },
  { key: 'conifer-layered', weight: 7 },
  { key: 'dead-tree-forked', weight: 0.7 },
  { key: 'deadwood-stump', weight: 0.45 },
  { key: 'deadwood-broken', weight: 0.35 },
] satisfies readonly ProceduralObjectVariant[];

const BUSH_VARIANTS = BUSH_PRESETS.map(({ key, weight }) => ({ key, weight }));

const ROCK_VARIANTS = ROCK_PRESETS.map(({ key, weight }) => ({ key, weight }));
const DEFAULT_ALLOWED_BIOMES = [BiomeId.Snow, BiomeId.Island] as const;

export function WinterTreeBatch({ placements, scaleMultiplier = 1, colliders = true }: ProceduralObjectBatchProps) {
  const batches = new Map<string, ProceduralObjectInstance[]>();
  for (const placement of placements) {
    const key = placement.variantKey ?? BROADLEAF_PRESETS[0].key;
    const batch = batches.get(key);
    if (batch) {
      batch.push(placement);
    } else {
      batches.set(key, [placement]);
    }
  }

  return (
    <>
      {[...batches].map(([key, instances]) => {
        const coniferPreset = findConiferPreset(key);
        if (coniferPreset) return (
          <ConiferBatch
            key={key}
            preset={{ ...coniferPreset, scale: coniferPreset.scale * scaleMultiplier }}
            instances={instances}
            colliders={colliders}
          />
        );
        const deadTreePreset = findDeadTreePreset(key);
        if (deadTreePreset) return (
          <DeadTreeBatch
            key={key}
            preset={{ ...deadTreePreset, scale: deadTreePreset.scale * scaleMultiplier }}
            instances={instances}
            colliders={colliders}
          />
        );
        const deadwoodPreset = findDeadwoodPreset(key);
        if (deadwoodPreset) return (
          <DeadwoodBatch
            key={key}
            preset={{ ...deadwoodPreset, scale: deadwoodPreset.scale * scaleMultiplier }}
            instances={instances}
            colliders={colliders}
          />
        );
        return (
          <ReferenceBroadleafBatch
            key={key}
            preset={{
              ...findBroadleafPreset(key),
              scale: findBroadleafPreset(key).scale * scaleMultiplier,
            }}
            instances={instances}
            colliders={colliders}
          />
        );
      })}
    </>
  );
}

export function WinterBushBatch({ placements, scaleMultiplier = 1 }: ProceduralObjectBatchProps) {
  const batches = new Map<string, ProceduralObjectInstance[]>();
  for (const placement of placements) {
    const key = placement.variantKey ?? BUSH_PRESETS[0].key;
    const batch = batches.get(key);
    if (batch) {
      batch.push(placement);
    } else {
      batches.set(key, [placement]);
    }
  }

  return (
    <>
      {[...batches].map(([key, instances]) => (
        <BushBatch
          key={key}
          preset={{ ...findBushPreset(key), scale: findBushPreset(key).scale * scaleMultiplier }}
          instances={instances}
        />
      ))}
    </>
  );
}

export function WinterRockBatch({ placements, scaleMultiplier = 1, colliders = true }: ProceduralObjectBatchProps) {
  const batches = new Map<string, ProceduralObjectInstance[]>();
  for (const placement of placements) {
    const [x, y, z] = placement.position;
    const [normalX, normalY, normalZ] = placement.normal;
    const positionLength = Math.hypot(x, y, z);
    const normalLength = Math.hypot(normalX, normalY, normalZ);
    const slopeAlignment = Math.abs(
      (x * normalX + y * normalY + z * normalZ)
      / Math.max(0.0001, positionLength * normalLength),
    );
    if (slopeAlignment < 0.82) continue;

    const key = placement.variantKey ?? ROCK_PRESETS[0].key;
    const batch = batches.get(key);
    if (batch) {
      batch.push(placement);
    } else {
      batches.set(key, [placement]);
    }
  }

  return (
    <>
      {[...batches].map(([key, instances]) => (
        <RockBatch
          key={key}
          preset={{ ...findRockPreset(key), scale: findRockPreset(key).scale * scaleMultiplier }}
          instances={instances}
          colliders={colliders}
        />
      ))}
    </>
  );
}

const DEFAULT_OBJECTS: readonly ProceduralObjectDefinition[] = [
  {
    key: 'winter-tree',
    weight: 65,
    variants: TREE_VARIANTS,
    renderBatch: WinterTreeBatch,
  },
  {
    key: 'winter-bush',
    weight: 15,
    variants: BUSH_VARIANTS,
    renderBatch: WinterBushBatch,
  },
  {
    key: 'winter-rock',
    weight: 24,
    variants: ROCK_VARIANTS,
    renderBatch: WinterRockBatch,
  },
];

function selectDefinition(
  definitions: readonly ProceduralObjectDefinition[],
  random: number,
): ProceduralObjectDefinition | undefined {
  const totalWeight = definitions.reduce((sum, definition) =>
    sum + Math.max(0, definition.weight), 0);
  if (totalWeight <= 0) return undefined;

  let cursor = random * totalWeight;
  for (const definition of definitions) {
    cursor -= Math.max(0, definition.weight);
    if (cursor <= 0) return definition;
  }
  return definitions.at(-1);
}

function selectVariant(
  variants: readonly ProceduralObjectVariant[] | undefined,
  random: number,
): ProceduralObjectVariant | undefined {
  if (!variants?.length) return undefined;

  const totalWeight = variants.reduce((sum, variant) =>
    sum + Math.max(0, variant.weight), 0);
  if (totalWeight <= 0) return undefined;

  let cursor = random * totalWeight;
  for (const variant of variants) {
    cursor -= Math.max(0, variant.weight);
    if (cursor <= 0) return variant;
  }
  return variants.at(-1);
}

function ProceduralPlanetObjects({
  terrain: providedTerrain,
  terrainCacheKey,
  allowedBiomes = DEFAULT_ALLOWED_BIOMES,
  sampleCount = 800,
  seed = 20260704,
  placementChance = 0.75,
  biomePlacementChances,
  objects = DEFAULT_OBJECTS,
  treeScaleMultiplier = 1,
  treeDensity = 1,
  treeClusterStrength = 0,
  treeVariantMix = 'default',
  bushScaleMultiplier = 1,
  bushDensity = 1,
  rockScaleMultiplier = 1,
  rockDensity = 1,
  objectZoneStrength = 0,
  colliders = true,
}: ProceduralPlanetObjectsProps) {
  const terrain = useMemo(() => providedTerrain ?? new Geometry().snowyPlanetGeometry, [providedTerrain]);
  const placements = useMemo(
    () => {
      const options: PlanetPlacementOptions = {
        sampleCount,
        terrainCacheKey,
        seed,
        placementChance,
        biomePlacementChances,
        allowedBiomes,
        rayStartRadius: planetSettings.radius + planetSettings.mountainHeight + 100,
      };
      const cached = getCachedPlanetObjectPlacements(options);
      if (cached) return cached;
      return createPlanetObjectPlacements(terrain, options);
    },
    [terrain, terrainCacheKey, sampleCount, seed, placementChance, biomePlacementChances, allowedBiomes],
  );
  const batches = useMemo(() => {
    const grouped = new Map<string, {
      definition: ProceduralObjectDefinition;
      placements: ProceduralObjectInstance[];
    }>();
    for (const placement of placements) {
      const definition = selectDefinition(objects, placement.objectRandom ?? placement.random);
      if (!definition) continue;
      const variants = definition.key === 'winter-tree' && treeVariantMix === 'miniature'
        ? MINIATURE_TREE_VARIANTS
        : definition.variants;
      const variant = selectVariant(variants, placement.variantRandom);
      const instance = variant
        ? { ...placement, variantKey: variant.key }
        : placement;
      const batch = grouped.get(definition.key);
      if (batch) {
        batch.placements.push(instance);
      } else {
        grouped.set(definition.key, { definition, placements: [instance] });
      }
    }
    return [...grouped.values()];
  }, [objects, placements, treeVariantMix]);
  return (
    <group name="procedural-planet-objects">
      {batches.map(({ definition, placements: batchPlacements }) => {
        const BatchRenderer = definition.renderBatch;
        const density = definition.key === 'winter-tree'
          ? treeDensity
          : definition.key === 'winter-bush'
            ? bushDensity
            : definition.key === 'winter-rock'
              ? rockDensity
              : 1;
        const scaleMultiplier = definition.key === 'winter-tree'
          ? treeScaleMultiplier
          : definition.key === 'winter-bush'
            ? bushScaleMultiplier
            : definition.key === 'winter-rock'
              ? rockScaleMultiplier
              : 1;
        const renderedPlacements = density < 1
          || objectZoneStrength > 0
          || definition.key === 'winter-rock'
          ? batchPlacements.filter((placement) => {
              if (definition.key === 'winter-rock' && placement.nearIceOrWater) {
                return false;
              }
              const [x, y, z] = placement.position;
              const radius = Math.max(0.0001, Math.hypot(x, y, z));
              const latitude = y / radius;
              const normalizedX = x / radius;
              const normalizedZ = z / radius;
              const boundaryWave = (
                Math.sin(normalizedX * 7.2 + normalizedZ * 2.4) * 0.025
                + Math.cos(normalizedZ * 8.4 - normalizedX * 1.8) * 0.018
              );
              const localLatitude = latitude + boundaryWave;
              // Three readable bands by surface area: forest / open ice and river / rocks.
              const forestWeight = THREE.MathUtils.smoothstep(localLatitude, 0.27, 0.39);
              const rockWeight = 1 - THREE.MathUtils.smoothstep(localLatitude, -0.39, -0.27);
              let zoneFactor = 1;

              if (definition.key === 'winter-tree') {
                const longitudeVariation = THREE.MathUtils.clamp((
                  Math.sin(x * 0.021 + z * 0.008)
                  + Math.cos(z * 0.025 - x * 0.006)
                  + Math.sin((x + z) * 0.013)
                  + 3
                ) / 6, 0, 1);
                const treeGrove = Math.pow(longitudeVariation, 1.35);
                const clusterFactor = THREE.MathUtils.lerp(2.2, 6.8, treeGrove);
                const legacyFactor = THREE.MathUtils.lerp(1, clusterFactor, treeClusterStrength);
                zoneFactor = THREE.MathUtils.lerp(
                  legacyFactor,
                  clusterFactor * forestWeight,
                  objectZoneStrength,
                );
              } else if (definition.key === 'winter-rock') {
                const rockVariation = THREE.MathUtils.clamp((
                  Math.cos(x * 0.019 - z * 0.011)
                  + Math.sin(z * 0.027 + x * 0.005)
                  + 2
                ) / 4, 0, 1);
                const rockCluster = Math.pow(rockVariation, 1.45);
                const clusteredRockFactor = THREE.MathUtils.lerp(1.15, 3.45, rockCluster);
                zoneFactor = THREE.MathUtils.lerp(
                  1,
                  clusteredRockFactor * rockWeight,
                  objectZoneStrength,
                );
              } else if (definition.key === 'winter-bush') {
                const zonedFactor = forestWeight * 0.24 + rockWeight * 0.06;
                zoneFactor = THREE.MathUtils.lerp(1, zonedFactor, objectZoneStrength);
              }

              return placement.variantRandom < Math.min(1, density * zoneFactor);
            })
          : batchPlacements;
        return (
          <BatchRenderer
            key={definition.key}
            placements={renderedPlacements}
            scaleMultiplier={scaleMultiplier}
            colliders={colliders}
          />
        );
      })}
    </group>
  );
}

// Camera/culling transitions do not change placements. Preserve batch props so
// instance buffers, culling bounds and collider transforms stay cached.
export default memo(ProceduralPlanetObjects);
