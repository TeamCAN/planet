import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { usePlanetLightBounceEntity } from '@/core/hooks/usePlanetLightBounceEntity';

export interface PlanetInstanceTransform {
  readonly position: readonly [number, number, number];
}

export interface InstancedPlanetMesh {
  readonly key: string;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
}

interface InstancedPlanetObjectsProps {
  meshes: readonly InstancedPlanetMesh[];
  instances: readonly PlanetInstanceTransform[];
  scale?: number | readonly [number, number, number];
  altitude?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  name?: string;
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);

export function InstancedPlanetObjects({
  meshes,
  instances,
  scale = 1,
  altitude = 0,
  castShadow = true,
  receiveShadow = true,
  name = 'instanced-planet-objects',
}: InstancedPlanetObjectsProps) {
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const groupRef = useRef<THREE.Group>(null);
  usePlanetLightBounceEntity(groupRef);

  useLayoutEffect(() => {
    const position = new THREE.Vector3();
    const radialUp = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const matrix = new THREE.Matrix4();
    const instanceScale = typeof scale === 'number'
      ? new THREE.Vector3(scale, scale, scale)
      : new THREE.Vector3(scale[0], scale[1], scale[2]);

    instances.forEach((instance, instanceIndex) => {
      position.fromArray(instance.position);
      radialUp.copy(position).normalize();
      position.addScaledVector(radialUp, altitude);
      quaternion.setFromUnitVectors(WORLD_UP, radialUp);
      matrix.compose(position, quaternion, instanceScale);

      refs.current.forEach((mesh) => mesh?.setMatrixAt(instanceIndex, matrix));
    });

    refs.current.forEach((mesh) => {
      if (!mesh) return;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    });

  }, [instances, meshes, scale, altitude]);

  return (
    <group ref={groupRef} name={name}>
      {meshes.map((mesh, index) => (
        <instancedMesh
          key={mesh.key}
          ref={(instance) => { refs.current[index] = instance; }}
          args={[mesh.geometry, mesh.material, instances.length]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        />
      ))}
    </group>
  );
}
