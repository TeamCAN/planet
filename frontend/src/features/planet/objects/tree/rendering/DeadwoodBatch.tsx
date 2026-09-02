import { useEffect, useMemo } from 'react';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  InstancedPlanetObjects,
  type PlanetInstanceTransform,
} from '@/global/components/canvas/helpers/InstancedPlanetObjects';
import { createDeadwoodGeometry } from '../geometry/deadwoodGeometry';
import type { DeadwoodPreset } from '../config/deadwoodPresets';
import { VEGETATION_RENDER_LAYER } from '@/features/planet/renderLayers';
import { TreeColliderBatch } from '../../rendering/PlanetObjectColliders';

interface DeadwoodBatchProps {
  readonly instances: readonly PlanetInstanceTransform[];
  readonly preset: DeadwoodPreset;
  readonly colliders?: boolean;
}

export function DeadwoodBatch({ instances, preset, colliders = true }: DeadwoodBatchProps) {
  const geometry = useMemo(
    () => createDeadwoodGeometry(preset.kind, preset.seed),
    [preset.kind, preset.seed],
  );
  const material = useMemo(() => new MeshStandardNodeMaterial({
    color: preset.color,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  }), [preset.color]);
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
        <TreeColliderBatch
          trunkGeometry={geometry}
          instances={instances}
          scale={preset.scale}
          altitude={-1}
        />
      )}
    </>
  );
}
