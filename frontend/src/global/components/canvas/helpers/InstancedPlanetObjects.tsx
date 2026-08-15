import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { usePlanetLightBounceEntity } from '@/core/hooks/usePlanetLightBounceEntity';
import { useCullableInstancedMeshes } from '@/features/planet/hooks/useCullableObject';
import { useGpuPreparationRegistration } from '@/features/graphic/gpuPreparation/GpuPreparationRegistry';

export interface PlanetInstanceTransform {
  readonly position: readonly [number, number, number];
  readonly normal?: readonly [number, number, number];
  readonly rotationY?: number;
  readonly scaleMultiplier?: number | readonly [number, number, number];
}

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

const WORLD_UP = new THREE.Vector3(0, 1, 0);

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
  const registerGpuPreparation = useGpuPreparationRegistration();
  usePlanetLightBounceEntity(groupRef);
  const instanceMatrices = useMemo(() => {
    const position = new THREE.Vector3();
    const radialUp = new THREE.Vector3();
    const placementUp = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const localRotation = new THREE.Quaternion();
    const instanceScale = typeof scale === 'number'
      ? new THREE.Vector3(scale, scale, scale)
      : new THREE.Vector3(scale[0], scale[1], scale[2]);

    return instances.map((instance) => {
      position.fromArray(instance.position);
      radialUp.copy(position).normalize();
      placementUp.copy(radialUp);
      if (alignToSurfaceNormal && instance.normal) {
        placementUp.fromArray(instance.normal).normalize();
        if (placementUp.dot(radialUp) < 0) placementUp.negate();
        placementUp.lerp(radialUp, 0.35).normalize();
      }
      position.addScaledVector(placementUp, altitude);
      quaternion.setFromUnitVectors(WORLD_UP, placementUp);
      if (instance.rotationY) {
        localRotation.setFromAxisAngle(WORLD_UP, instance.rotationY);
        quaternion.multiply(localRotation);
      }
      const resolvedScale = instanceScale.clone();
      if (typeof instance.scaleMultiplier === 'number') {
        resolvedScale.multiplyScalar(instance.scaleMultiplier);
      } else if (instance.scaleMultiplier) {
        resolvedScale.multiply(new THREE.Vector3(...instance.scaleMultiplier));
      }
      return new THREE.Matrix4().compose(position, quaternion, resolvedScale);
    });
  }, [altitude, alignToSurfaceNormal, instances, scale]);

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
    group.visible = false;
    return registerGpuPreparation({
      label: name,
      meshes,
      reveal: () => {
        group.visible = true;
      },
    });
  }, [meshes, name, registerGpuPreparation]);

  useCullableInstancedMeshes(refs, instanceMatrices, cullable, {
    insideBehavior: 'hide',
  });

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
