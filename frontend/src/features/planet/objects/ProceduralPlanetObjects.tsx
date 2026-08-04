import { useMemo, type ComponentType } from 'react';
import { BiomeId } from '@/features/biome';
import { InstancedTreeRenderer } from '@/global/components/canvas/models/TreeRenderer';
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
  physics?: boolean;
  sampleCount?: number;
  seed?: number;
  placementChance?: number;
  objects?: readonly ProceduralObjectDefinition[];
}

const TREE_VARIANTS = Array.from({ length: 20 }, (_, index) => ({
  key: String(index + 1).padStart(3, '0'),
  weight: 1,
})) satisfies readonly ProceduralObjectVariant[];

function WinterTreeBatch({ placements }: ProceduralObjectBatchProps) {
  const batches = new Map<string, ProceduralObjectInstance[]>();
  for (const placement of placements) {
    const type = placement.variantKey ?? TREE_VARIANTS[0].key;
    const batch = batches.get(type);
    if (batch) {
      batch.push(placement);
    } else {
      batches.set(type, [placement]);
    }
  }

  return (
    <>
      {[...batches].map(([type, batchPlacements]) => (
        <InstancedTreeRenderer
          key={type}
          type={type}
          instances={batchPlacements}
        />
      ))}
    </>
  );
}

const DEFAULT_OBJECTS: readonly ProceduralObjectDefinition[] = [{
  key: 'winter-tree',
  weight: 1,
  variants: TREE_VARIANTS,
  renderBatch: WinterTreeBatch,
}];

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
  sampleCount = 420,
  seed = 20260704,
  placementChance = 0.55,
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
      const definition = selectDefinition(objects, placement.random);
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
  }, [objects, placements]);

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
