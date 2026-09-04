import { useEffect, useMemo } from 'react';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  InstancedPlanetObjects,
  type PlanetInstanceTransform,
} from '@/global/components/canvas/helpers/InstancedPlanetObjects';
import { getWatercolorLeafTexture } from '../../foliage/createWatercolorLeafTexture';
import {
  FoliageNodeMaterial,
  createFoliageShadowMaterial,
} from '@/features/graphic/materials/FoliageMaterial';
import { createFoliageShadowGeometry } from '../../foliage/createFoliageShadowProxy';
import { createConiferGeometry } from '../geometry/coniferGeometry';
import type { ConiferPreset } from '../config/coniferPresets';
import { NEAR_SHADOW_ONLY_LAYER } from '@/features/shadow/shadowLayers';
import { TREE_WOOD_COLORS } from '../config/treePalette';
import { VEGETATION_RENDER_LAYER } from '@/features/planet/renderLayers';
import { TreeColliderBatch } from '../../rendering/PlanetObjectColliders';

interface ConiferBatchProps {
  readonly instances: readonly PlanetInstanceTransform[];
  readonly preset: ConiferPreset;
  readonly colliders?: boolean;
}

export function ConiferBatch({ instances, preset, colliders = true }: ConiferBatchProps) {
  const geometry = useMemo(() => createConiferGeometry(preset.seed), [preset.seed]);
  const leafShadowGeometry = useMemo(
    () => createFoliageShadowGeometry(geometry.leaves),
    [geometry.leaves],
  );
  const leafTexture = useMemo(() => getWatercolorLeafTexture(), []);
  const materials = useMemo(() => {
    const wood = new MeshStandardNodeMaterial({
      color: TREE_WOOD_COLORS.conifer,
      roughness: 1,
      metalness: 0,
      flatShading: true,
    });
    const leaves = new FoliageNodeMaterial(leafTexture, preset.scale, 0.42);
    const leafShadow = createFoliageShadowMaterial(leafTexture);
    return { wood, leaves, leafShadow };
  }, [leafTexture, preset.scale]);
  const meshes = useMemo(() => [
    {
      key: `${preset.key}-wood`,
      geometry: geometry.wood,
      material: materials.wood,
      castShadow: true,
      receiveShadow: true,
      renderLayer: VEGETATION_RENDER_LAYER,
    },
    {
      key: `${preset.key}-leaves`,
      geometry: geometry.leaves,
      material: materials.leaves,
      castShadow: false,
      receiveShadow: true,
      renderLayer: VEGETATION_RENDER_LAYER,
    },
    {
      key: `${preset.key}-leaf-shadow`,
      geometry: leafShadowGeometry,
      material: materials.leafShadow,
      castShadow: true,
      receiveShadow: false,
      renderLayer: NEAR_SHADOW_ONLY_LAYER,
    },
  ], [geometry, leafShadowGeometry, materials, preset.key]);

  useEffect(() => () => {
    geometry.wood.dispose();
    geometry.leaves.dispose();
    leafShadowGeometry.dispose();
    materials.wood.dispose();
    materials.leaves.dispose();
    materials.leafShadow.dispose();
  }, [geometry, leafShadowGeometry, leafTexture, materials]);

  return (
    <>
      <InstancedPlanetObjects
        name={preset.key}
        meshes={meshes}
        instances={instances}
        scale={preset.scale}
        altitude={-1}
        cullable
      />
      {colliders && (
        <TreeColliderBatch
          trunkGeometry={geometry.wood}
          instances={instances}
          scale={preset.scale}
          altitude={-1}
        />
      )}
    </>
  );
}
