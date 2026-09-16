import { useEffect, useMemo } from 'react';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  InstancedPlanetObjects,
  type PlanetInstanceTransform,
} from '@/global/components/canvas/helpers/InstancedPlanetObjects';
import { createDeadTreeGeometry } from '../geometry/deadTreeGeometry';
import type { DeadTreePreset } from '../config/deadTreePresets';
import { TREE_WOOD_COLORS } from '../config/treePalette';
import { VEGETATION_RENDER_LAYER } from '@/features/planet/renderLayers';
import { TreeColliderBatch } from '../../rendering/PlanetObjectColliders';

interface DeadTreeBatchProps {
  readonly instances: readonly PlanetInstanceTransform[];
  readonly preset: DeadTreePreset;
  readonly colliders?: boolean;
}

export function DeadTreeBatch({ instances, preset, colliders = true }: DeadTreeBatchProps) {
  const geometry = useMemo(() => createDeadTreeGeometry(preset.seed), [preset.seed]);
  const material = useMemo(() => new MeshStandardNodeMaterial({
    color: TREE_WOOD_COLORS.deadTree,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  }), []);
  const meshes = useMemo(() => [{
    key: `${preset.key}-wood`,
    geometry,
    material,
    renderLayer: VEGETATION_RENDER_LAYER,
  }], [geometry, material, preset.key]);

  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);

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
        <TreeColliderBatch trunkGeometry={geometry} instances={instances} scale={preset.scale} altitude={-1} />
      )}
    </>
  );
}
