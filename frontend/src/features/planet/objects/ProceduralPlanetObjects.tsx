import { useMemo, type ComponentType } from 'react';
import { BiomeId } from '@/features/biome';
import {
  InstancedTexturedFbxRenderer,
} from '@/global/components/canvas/models/TreeRenderer';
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
import Geometry from '@/features/planet/Geometry';
import { planetSettings } from '@/features/planet/constants';
import {
  createPlanetObjectPlacements,
  type PlanetObjectPlacement,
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
}

export interface ProceduralObjectBatchProps {
  readonly placements: readonly ProceduralObjectInstance[];
}

export interface ProceduralPlanetObjectsProps {
  sampleCount?: number;
  seed?: number;
  placementChance?: number;
  objects?: readonly ProceduralObjectDefinition[];
}

const TREE_VARIANTS = [
  ...BROADLEAF_PRESETS.map(({ key, weight }) => ({ key, weight })),
  ...CONIFER_PRESETS.map(({ key, weight }) => ({ key, weight })),
  ...DEAD_TREE_PRESETS.map(({ key, weight }) => ({ key, weight })),
  ...DEADWOOD_PRESETS.map(({ key, weight }) => ({ key, weight })),
] satisfies readonly ProceduralObjectVariant[];

const BUSH_VARIANTS = Array.from({ length: 20 }, (_, index) => ({
  key: String(index + 1).padStart(3, '0'),
  weight: 1,
})) satisfies readonly ProceduralObjectVariant[];

const HILL_VARIANTS = Array.from({ length: 5 }, (_, index) => ({
  key: String(index + 1).padStart(3, '0'),
  weight: 1,
})) satisfies readonly ProceduralObjectVariant[];

const MOUNTAIN_VARIANTS = Array.from({ length: 5 }, (_, index) => ({
  key: String(index + 6).padStart(3, '0'),
  weight: 1,
})) satisfies readonly ProceduralObjectVariant[];

const PLATEAU_VARIANTS = Array.from({ length: 5 }, (_, index) => ({
  key: String(index + 1).padStart(3, '0'),
  weight: 1,
})) satisfies readonly ProceduralObjectVariant[];

function WinterTreeBatch({ placements }: ProceduralObjectBatchProps) {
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
            preset={coniferPreset}
            instances={instances}
          />
        );
        const deadTreePreset = findDeadTreePreset(key);
        if (deadTreePreset) return (
          <DeadTreeBatch
            key={key}
            preset={deadTreePreset}
            instances={instances}
          />
        );
        const deadwoodPreset = findDeadwoodPreset(key);
        if (deadwoodPreset) return (
          <DeadwoodBatch
            key={key}
            preset={deadwoodPreset}
            instances={instances}
          />
        );
        return (
          <ReferenceBroadleafBatch
            key={key}
            preset={findBroadleafPreset(key)}
            instances={instances}
          />
        );
      })}
    </>
  );
}

function SnowmanBatch({ placements }: ProceduralObjectBatchProps) {
  return (
    <InstancedTexturedFbxRenderer
      name="instanced-snowman"
      path="/assets/models/winter/Snowman.fbx"
      texturePath="/assets/models/winter/Snowman.png"
      instances={placements}
      rotationX={-Math.PI / 2}
      color={0xffffff}
      scale={0.05}
      flatShading
    />
  );
}

function BushBatch({ placements }: ProceduralObjectBatchProps) {
  const batches = new Map<string, ProceduralObjectInstance[]>();
  for (const placement of placements) {
    const variant = placement.variantKey ?? BUSH_VARIANTS[0].key;
    const batch = batches.get(variant);
    if (batch) {
      batch.push(placement);
    } else {
      batches.set(variant, [placement]);
    }
  }

  return (
    <>
      {[...batches].map(([variant, batchPlacements]) => (
        <InstancedTexturedFbxRenderer
          key={variant}
          name={`instanced-winter-bush-${variant}`}
          path={`/assets/models/winter/Bush_winter_${variant}.fbx`}
          texturePath="/assets/models/winter/T_Bush_winter.png"
          instances={batchPlacements}
          color={0xffffff}
          scale={0.04}
          flatShading
        />
      ))}
    </>
  );
}

interface WinterTerrainBatchProps extends ProceduralObjectBatchProps {
  readonly filePrefix: string;
  readonly name: string;
  readonly scale?: number;
  readonly altitude?: number;
}

function WinterTerrainBatch({
  placements,
  filePrefix,
  name,
  scale = 0.04,
  altitude = -4,
}: WinterTerrainBatchProps) {
  const batches = new Map<string, ProceduralObjectInstance[]>();
  for (const placement of placements) {
    const variant = placement.variantKey ?? '001';
    const batch = batches.get(variant);
    if (batch) {
      batch.push(placement);
    } else {
      batches.set(variant, [placement]);
    }
  }

  return (
    <>
      {[...batches].map(([variant, batchPlacements]) => (
        <InstancedTexturedFbxRenderer
          key={variant}
          name={`instanced-${name}-${variant}`}
          path={`/assets/models/winter/${filePrefix}_${variant}.fbx`}
          texturePath="/assets/models/winter/T_Mountains_winter_32.png"
          instances={batchPlacements}
          color={0xffffff}
          scale={scale}
          altitude={altitude}
          flatShading
          receiveShadow={false}
          alignToSurfaceNormal
        />
      ))}
    </>
  );
}

function HillBatch({ placements }: ProceduralObjectBatchProps) {
  return (
    <WinterTerrainBatch
      placements={placements}
      filePrefix="Hill_winter"
      name="winter-hill"
      scale={0.012}
      altitude={-3}
    />
  );
}

function MountainBatch({ placements }: ProceduralObjectBatchProps) {
  const minimumRadius =
    planetSettings.radius + planetSettings.seaLevel + 15;
  const minimumRadiusSquared = minimumRadius * minimumRadius;
  const inlandPlacements = placements.filter(({ position: [x, y, z] }) =>
    x * x + y * y + z * z >= minimumRadiusSquared);

  return (
    <WinterTerrainBatch
      placements={inlandPlacements}
      filePrefix="Mountain_winter"
      name="winter-mountain"
      scale={0.012}
      altitude={-5}
    />
  );
}

function PlateauBatch({ placements }: ProceduralObjectBatchProps) {
  return (
    <WinterTerrainBatch
      placements={placements}
      filePrefix="Plateau_winter"
      name="winter-plateau"
      scale={0.009}
      altitude={-4}
    />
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
    key: 'snowman',
    weight: 5,
    renderBatch: SnowmanBatch,
  },
  {
    key: 'winter-bush',
    weight: 15,
    variants: BUSH_VARIANTS,
    renderBatch: BushBatch,
  },
  {
    key: 'winter-hill',
    weight: 12,
    variants: HILL_VARIANTS,
    renderBatch: HillBatch,
  },
  {
    key: 'winter-plateau',
    weight: 10,
    variants: PLATEAU_VARIANTS,
    renderBatch: PlateauBatch,
  },
  {
    key: 'winter-mountain',
    weight: 8,
    variants: MOUNTAIN_VARIANTS,
    renderBatch: MountainBatch,
  },
];

const placementCache = new Map<string, PlanetObjectPlacement[]>();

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

export default function ProceduralPlanetObjects({
  sampleCount = 800,
  seed = 20260704,
  placementChance = 0.75,
  objects = DEFAULT_OBJECTS,
}: ProceduralPlanetObjectsProps) {
  const terrain = useMemo(() => new Geometry().snowyPlanetGeometry, []);
  const placements = useMemo(
    () => {
      const cacheKey = `${sampleCount}:${seed}:${placementChance}`;
      const cached = placementCache.get(cacheKey);
      if (cached) return cached;

      const created = createPlanetObjectPlacements(terrain, {
        sampleCount,
        seed,
        placementChance,
        allowedBiomes: [BiomeId.Snow],
        rayStartRadius: planetSettings.radius + planetSettings.mountainHeight + 100,
      });
      placementCache.set(cacheKey, created);
      return created;
    },
    [terrain, sampleCount, seed, placementChance],
  );
  const batches = useMemo(() => {
    const grouped = new Map<string, {
      definition: ProceduralObjectDefinition;
      placements: ProceduralObjectInstance[];
    }>();
    for (const placement of placements) {
      const objectRandom = placementChance > 0
        ? Math.min(placement.random / placementChance, 1 - Number.EPSILON)
        : 0;
      const definition = selectDefinition(objects, objectRandom);
      if (!definition) continue;
      const variant = selectVariant(definition.variants, placement.variantRandom);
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
  }, [objects, placementChance, placements]);

  return (
    <group name="procedural-planet-objects">
      {batches.map(({ definition, placements: batchPlacements }) => {
        const BatchRenderer = definition.renderBatch;
        return (
          <BatchRenderer
            key={definition.key}
            placements={batchPlacements}
          />
        );
      })}
    </group>
  );
}
