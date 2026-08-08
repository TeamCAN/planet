import { useLoader } from '@react-three/fiber';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { TextureLoader } from 'three';
import * as THREE from 'three';
import { useMemo, useRef } from 'react';
import {
  InstancedPlanetObjects,
  type PlanetInstanceTransform,
} from '@/global/components/canvas/helpers/InstancedPlanetObjects';
import { useCullableObject } from '@/features/planet/hooks/useCullableObject';
import { StandardNodeMaterial } from '@/features/graphic/materials/StandardNodeMaterial';
import { MeshStandardNodeMaterial } from 'three/webgpu';


interface TreeProps{
  type: string
}

interface TreeRendererProps extends TreeProps {
  position?: [number, number, number];
  altitude?: number;
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const DEFAULT_TREE_POSITION: [number, number, number] = [0, 0, 0];

// Loads a winter tree FBX model of the given type along with its texture, and renders its meshes.
const Tree = ({type}: {type: string}) => {
  const groupRef = useRef<THREE.Group>(null);
  const fbx = useLoader(FBXLoader, `/assets/models/tree/Tree_Winter_${type}.fbx`);
  const texture = useLoader(TextureLoader, '/assets/textures/tree/T_Tree_winter.png');

  // Extract only mesh children from the loaded FBX scene graph.
  const meshes = fbx.children.filter((child) => child instanceof THREE.Mesh) as THREE.Mesh[];
  useCullableObject(groupRef, { insideBehavior: 'hide' });

  return(
    <group ref={groupRef} scale={ 0.04 }>
      {meshes.map((mesh, index) => (
        <mesh
          key={index}
          geometry={mesh.geometry}
          castShadow
          receiveShadow
        >
          <StandardNodeMaterial
            map={texture}
            map-flipY={true}
          />
        </mesh>
      ))}
    </group>
  )
};

export function TreeRenderer({ position = DEFAULT_TREE_POSITION, altitude = -1, type }: TreeRendererProps) {
  const transform = useMemo(() => {
    const treePosition = new THREE.Vector3(...position);
    const radialUp = treePosition.lengthSq() > 0
      ? treePosition.clone().normalize()
      : WORLD_UP.clone();
    treePosition.addScaledVector(radialUp, altitude);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(WORLD_UP, radialUp);
    return { position: treePosition, quaternion };
  }, [altitude, position]);

  return (
    <group position={transform.position} quaternion={transform.quaternion}>
      <Tree type={type}/>
    </group>
  );
}

interface InstancedTreeRendererProps {
  type: string;
  instances: readonly PlanetInstanceTransform[];
  altitude?: number;
}

export function InstancedTreeRenderer({
  type,
  instances,
  altitude = -1,
}: InstancedTreeRendererProps) {
  const fbx = useLoader(FBXLoader, `/assets/models/tree/Tree_Winter_${type}.fbx`);
  const texture = useLoader(TextureLoader, '/assets/textures/tree/T_Tree_winter.png');
  const meshes = useMemo(
    () => fbx.children.filter((child) => child instanceof THREE.Mesh) as THREE.Mesh[],
    [fbx],
  );
  const material = useMemo(
    () => new MeshStandardNodeMaterial({ map: texture }),
    [texture],
  );
  const instancedMeshes = useMemo(
    () => meshes.map((mesh) => ({
      key: mesh.uuid,
      geometry: mesh.geometry,
      material,
    })),
    [meshes, material],
  );

  return (
    <InstancedPlanetObjects
      name={`instanced-tree-${type}`}
      meshes={instancedMeshes}
      instances={instances}
      scale={0.04}
      altitude={altitude}
      cullable
    />
  );
}
