import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import {
  InstancedPlanetObjects,
  type PlanetInstanceTransform,
} from '@/global/components/canvas/helpers/InstancedPlanetObjects';
import type { RockPreset } from '../config/rockPresets';
import { createProceduralRockGeometry } from '../geometry/proceduralRock';
import { SnowCoveredNodeMaterial } from '@/features/graphic/materials/SnowCoveredMaterial';
import { RockColliderBatch } from '../../rendering/PlanetObjectColliders';

interface RockInstance extends PlanetInstanceTransform {
  readonly random: number;
  readonly variantRandom: number;
}

interface RockBatchProps {
  readonly instances: readonly RockInstance[];
  readonly preset: RockPreset;
  readonly colliders?: boolean;
}

export function RockBatch({ instances, preset, colliders = true }: RockBatchProps) {
  const geometry = useMemo(
    () => createProceduralRockGeometry(preset.geometry),
    [preset.geometry],
  );
  const material = useMemo(() => new SnowCoveredNodeMaterial({
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0,
    flatShading: true,
    snowCoverage: {
      coverage: preset.snowCoverage,
      minimumSlope: 0.22,
      fullCoverageSlope: 0.76,
      breakup: 0.055,
    },
  }), [preset.snowCoverage]);
  const meshes = useMemo(() => [{
    key: `${preset.key}-stone`,
    geometry,
    material,
  }], [geometry, material, preset.key]);
  const transforms = useMemo(() => instances.map((instance) => ({
    ...instance,
    rotationY: instance.variantRandom * Math.PI * 2,
    scaleMultiplier: (() => {
      const sizeRoll = (instance.variantRandom * 1.618 + instance.random * 0.731) % 1;
      const widthRoll = (instance.variantRandom * 2.417) % 1;
      const depthRoll = (instance.variantRandom * 3.113) % 1;
      const uniformScale = THREE.MathUtils.lerp(
        preset.scaleRange[0],
        preset.scaleRange[1],
        sizeRoll,
      );
      return [
        uniformScale * (0.86 + widthRoll * 0.28),
        uniformScale * (0.92 + sizeRoll * 0.16),
        uniformScale * (0.86 + depthRoll * 0.28),
      ] as const;
    })(),
  })), [instances, preset.scaleRange]);

  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);

  return (
    <>
      <InstancedPlanetObjects
        name={preset.key}
        meshes={meshes}
        instances={transforms}
        scale={preset.scale}
        altitude={preset.altitude}
        alignToSurfaceNormal
        cullable
      />
      {colliders && (
        <RockColliderBatch
          geometry={geometry}
          instances={transforms}
          scale={preset.scale}
          altitude={preset.altitude}
          alignToSurfaceNormal
        />
      )}
    </>
  );
}
