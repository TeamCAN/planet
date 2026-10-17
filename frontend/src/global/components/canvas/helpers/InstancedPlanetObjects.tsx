import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { usePlanetLightBounceEntity } from '@/core/hooks/usePlanetLightBounceEntity';
import { useCullableInstancedMeshes } from '@/features/planet/hooks/useCullableObject';
import { useGpuPreparationRegistration } from '@/features/graphic/gpuPreparation/GpuPreparationRegistry';
import { useBrokenObstacleStore } from '@/features/planet/objects/stores/useBrokenObstacleStore';
import { NEAR_SHADOW_ONLY_LAYER, SHADOW_ONLY_LAYER } from '@/features/shadow/shadowLayers';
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
  const mainRefs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const shadowRefs = useRef<(THREE.InstancedMesh | null)[]>([]);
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
      mainRefs.current.forEach((mesh) => mesh?.setMatrixAt(instanceIndex, matrix));
      shadowRefs.current.forEach((mesh) => mesh?.setMatrixAt(instanceIndex, matrix));
    });

    for (const mesh of [...mainRefs.current, ...shadowRefs.current]) {
      if (!mesh) continue;
      mesh.count = instanceMatrices.length;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [instanceMatrices, meshes]);

  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!registerGpuPreparation || !group) return;
    // 이미 공개된 배치는 GPU 준비가 재등록돼도 표시 상태 유지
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

  useCullableInstancedMeshes(mainRefs, instanceMatrices, cullable, {
    // 해수면 반경 안쪽 카메라에서도 지형 위 식생 표시 유지
    insideBehavior: 'show',
    viewRole: 'main',
  });
  useCullableInstancedMeshes(shadowRefs, instanceMatrices, cullable, {
    insideBehavior: 'show',
    viewRole: 'shadow',
  });

  // WebGPU에서 0개 인스턴스의 행렬 버퍼가 0바이트 UBO로 생성되는 문제 방지
  if (instances.length === 0 || meshes.length === 0) return null;

  return (
    <group ref={groupRef} name={name} visible={!registerGpuPreparation} matrixAutoUpdate={false}>
      {meshes.map((mesh, index) => {
        const castsShadow = mesh.castShadow ?? castShadow;
        const shadowOnly = mesh.renderLayer === NEAR_SHADOW_ONLY_LAYER || mesh.renderLayer === SHADOW_ONLY_LAYER;
        const shadowProxy = cullable && castsShadow && !shadowOnly;
        return (
          <group key={mesh.key} matrixAutoUpdate={false}>
            <instancedMesh
              matrixAutoUpdate={false}
              ref={(instance) => {
                if (shadowOnly) shadowRefs.current[index] = instance;
                else mainRefs.current[index] = instance;
                instance?.layers.set(mesh.renderLayer ?? 0);
              }}
              args={[mesh.geometry, mesh.material, instances.length]}
              castShadow={castsShadow && !shadowProxy}
              receiveShadow={mesh.receiveShadow ?? receiveShadow}
            />
            {shadowProxy && (
              <instancedMesh
                matrixAutoUpdate={false}
                ref={(instance) => {
                  shadowRefs.current[meshes.length + index] = instance;
                  instance?.layers.set(SHADOW_ONLY_LAYER);
                }}
                args={[mesh.geometry, mesh.material, instances.length]}
                castShadow
                receiveShadow={false}
              />
            )}
          </group>
        );
      })}
    </group>
  );
}
