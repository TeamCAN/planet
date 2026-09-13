import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { usePlanetLightBounceEntity } from '@/core/hooks/usePlanetLightBounceEntity';
import { useCullableInstancedMeshes } from '@/features/planet/hooks/useCullableObject';
import { useGpuPreparationRegistration } from '@/features/graphic/gpuPreparation/GpuPreparationRegistry';
import {
  createPlanetInstanceMatrices,
  type PlanetInstanceTransform,
} from './planetInstanceTransforms';

export type { PlanetInstanceTransform } from './planetInstanceTransforms';

export interface InstancedPlanetMesh {
  readonly key: string;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
  readonly castShadow?: boolean;
  readonly receiveShadow?: boolean;
  readonly renderLayer?: number;
}

interface InstancedPlanetObjectsProps {
  meshes: readonly InstancedPlanetMesh[];
  instances: readonly PlanetInstanceTransform[];
  scale?: number | readonly [number, number, number];
  altitude?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  alignToSurfaceNormal?: boolean;
  name?: string;
  cullable?: boolean;
}

export function InstancedPlanetObjects({
  meshes,
  instances,
  scale = 1,
  altitude = 0,
  castShadow = true,
  receiveShadow = true,
  alignToSurfaceNormal = false,
  name = 'instanced-planet-objects',
  cullable = false,
}: InstancedPlanetObjectsProps) {
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const groupRef = useRef<THREE.Group>(null);
  const gpuRevealedRef = useRef(false);
  const registerGpuPreparation = useGpuPreparationRegistration();
  usePlanetLightBounceEntity(groupRef);
  const instanceMatrices = useMemo(() => createPlanetInstanceMatrices({
    instances,
    scale,
    altitude,
    alignToSurfaceNormal,
  }), [altitude, alignToSurfaceNormal, instances, scale]);

  useLayoutEffect(() => {
    instanceMatrices.forEach((matrix, instanceIndex) => {
      refs.current.forEach((mesh) => mesh?.setMatrixAt(instanceIndex, matrix));
    });

    refs.current.forEach((mesh) => {
      if (!mesh) return;
      mesh.count = instanceMatrices.length;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
  }, [instanceMatrices, meshes]);

  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!registerGpuPreparation || !group) return;
    // Material/mesh arrays may be recreated when gameplay-only props (such as
    // colliders or culling) change. Hide only for the initial GPU preparation;
    // hiding an already revealed batch here can leave it invisible because the
    // compile tracker intentionally skips an already completed loading session.
    if (!gpuRevealedRef.current) group.visible = false;
    return registerGpuPreparation({
      label: name,
      meshes,
      reveal: () => {
        gpuRevealedRef.current = true;
        group.visible = true;
      },
    });
  }, [meshes, name, registerGpuPreparation]);

  useCullableInstancedMeshes(refs, instanceMatrices, cullable, {
    // Gameplay cameras can sit below the sea-level occluder radius while
    // remaining above the actual terrain. Hiding in that state removed every
    // tree, bush, and rock as soon as landing enabled culling.
    insideBehavior: 'show',
  });

  // WebGPU에서 0개 인스턴스의 행렬 버퍼가 0바이트 UBO로 생성되는 문제 방지
  if (instances.length === 0 || meshes.length === 0) return null;

  return (
    <group ref={groupRef} name={name} visible={!registerGpuPreparation}>
      {meshes.map((mesh, index) => (
        <instancedMesh
          key={mesh.key}
          ref={(instance) => {
            refs.current[index] = instance;
            instance?.layers.set(mesh.renderLayer ?? 0);
          }}
          args={[mesh.geometry, mesh.material, instances.length]}
          castShadow={mesh.castShadow ?? castShadow}
          receiveShadow={mesh.receiveShadow ?? receiveShadow}
        />
      ))}
    </group>
  );
}
