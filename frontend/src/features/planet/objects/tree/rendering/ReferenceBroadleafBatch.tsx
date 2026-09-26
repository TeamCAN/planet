import { useEffect, useMemo } from 'react';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  InstancedPlanetObjects,
  type PlanetInstanceTransform,
} from '@/global/components/canvas/helpers/InstancedPlanetObjects';
import { createReferenceBroadleafGeometry } from '../geometry/referenceBroadleaf';
import { getWatercolorLeafTexture } from '../../foliage/createWatercolorLeafTexture';
import {
  FoliageNodeMaterial,
  createFoliageShadowMaterial,
} from '@/features/graphic/materials/FoliageMaterial';
import { createFoliageShadowGeometry } from '../../foliage/createFoliageShadowProxy';
import type { BroadleafPreset } from '../config/broadleafPresets';
import { NEAR_SHADOW_ONLY_LAYER } from '@/features/shadow/shadowLayers';
import { TREE_WOOD_COLORS } from '../config/treePalette';
import { VEGETATION_RENDER_LAYER } from '@/features/planet/renderLayers';
import { TreeColliderBatch } from '../../rendering/PlanetObjectColliders';

interface ReferenceBroadleafBatchProps {
  readonly instances: readonly PlanetInstanceTransform[];
  readonly preset: BroadleafPreset;
  readonly colliders?: boolean;
}

export function ReferenceBroadleafBatch({
  instances,
  preset,
  colliders = true,
}: ReferenceBroadleafBatchProps) {
  const geometry = useMemo(
    () => createReferenceBroadleafGeometry(preset.geometry),
    [preset.geometry],
  );
  const leafShadowGeometry = useMemo(
    () => createFoliageShadowGeometry(geometry.leaves),
    [geometry.leaves],
  );
  const leafTexture = useMemo(() => getWatercolorLeafTexture(), []);
  const materials = useMemo(() => {
    const wood = new MeshStandardNodeMaterial({
      color: preset.woodColor ?? TREE_WOOD_COLORS.broadleaf,
      roughness: 1,
      metalness: 0,
      flatShading: true,
    });
    const leaves = new FoliageNodeMaterial(leafTexture, preset.scale, preset.snowCoverage ?? 0.68);
    const leafShadow = createFoliageShadowMaterial(leafTexture);
    return { wood, leaves, leafShadow };
  }, [leafTexture, preset.scale, preset.snowCoverage, preset.woodColor]);
  const meshes = useMemo(() => [
    {
      key: 'reference-broadleaf-wood',
      geometry: geometry.wood,
      material: materials.wood,
      castShadow: true,
      receiveShadow: true,
      renderLayer: VEGETATION_RENDER_LAYER,
    },
    {
      key: 'reference-broadleaf-leaves',
      geometry: geometry.leaves,
      material: materials.leaves,
      castShadow: false,
      receiveShadow: true,
      renderLayer: VEGETATION_RENDER_LAYER,
    },
    {
      key: 'reference-broadleaf-leaf-shadow',
      geometry: leafShadowGeometry,
      material: materials.leafShadow,
      castShadow: true,
      receiveShadow: false,
      renderLayer: NEAR_SHADOW_ONLY_LAYER,
    },
  ], [geometry, leafShadowGeometry, materials]);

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
        name={`reference-broadleaf-${preset.key}`}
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
