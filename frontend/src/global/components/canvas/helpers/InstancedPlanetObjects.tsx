import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { usePlanetLightBounceEntity } from '@/core/hooks/usePlanetLightBounceEntity';
import { useCullableInstancedMeshes } from '@/features/planet/hooks/useCullableObject';
import { useGpuPreparationRegistration } from '@/features/graphic/gpuPreparation/GpuPreparationRegistry';
import { useBrokenObstacleStore } from '@/features/planet/objects/stores/useBrokenObstacleStore';
import {
  createPlanetInstanceMatrices,
  type PlanetInstanceTransform,
} from './planetInstanceTransforms';

export type { PlanetInstanceTransform } from './planetInstanceTransforms';

const HIDDEN_SCALE = new THREE.Vector3(0, 0, 0);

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
  const instanceIds = useMemo(() => instances.map((instance) => instance.id), [instances]);
  // 이 배치에서 부서진 인스턴스 인덱스만 문자열로 구독해 무관한 변경에는 다시 계산하지 않는다
  const brokenKey = useBrokenObstacleStore((state) => {
    let key = '';
    instanceIds.forEach((id, index) => {
      if (id != null && id in state.brokenUntil) key += `${index},`;
    });
    return key;
  });
  const instanceMatrices = useMemo(() => {
    const matrices = createPlanetInstanceMatrices({
      instances,
      scale,
      altitude,
      alignToSurfaceNormal,
    });
    // 위치는 유지한 채 스케일만 0으로 만들어 숨긴다 (바운딩 스피어/컬링 좌표 보존)
    for (const index of brokenKey.split(',')) {
      if (index) matrices[Number(index)].scale(HIDDEN_SCALE);
    }
    return matrices;
  }, [altitude, alignToSurfaceNormal, brokenKey, instances, scale]);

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
    <group ref={groupRef} name={name} visible={!registerGpuPreparation} matrixAutoUpdate={false}>
      {meshes.map((mesh, index) => (
        <instancedMesh
          matrixAutoUpdate={false}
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
