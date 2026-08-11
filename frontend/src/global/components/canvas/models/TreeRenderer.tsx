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

interface InstancedFbxRendererProps {
  path: string;
  instances: readonly PlanetInstanceTransform[];
  altitude?: number;
  scale?: number;
  rotationX?: number;
  color?: THREE.ColorRepresentation;
  texture?: THREE.Texture;
  flatShading?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  alignToSurfaceNormal?: boolean;
  name: string;
}

export function InstancedFbxRenderer({
  path,
  instances,
  altitude = -1,
  scale = 0.04,
  rotationX = 0,
  color,
  texture,
  flatShading = false,
  castShadow = true,
  receiveShadow = true,
  alignToSurfaceNormal = false,
  name,
}: InstancedFbxRendererProps) {
  const fbx = useLoader(FBXLoader, path);
  const instancedMeshes = useMemo(() => {
    fbx.updateMatrixWorld(true);
    const correction = new THREE.Matrix4().makeRotationX(rotationX);
    const entries: {
      key: string;
      geometry: THREE.BufferGeometry;
      material: THREE.Material;
    }[] = [];
    const bounds = new THREE.Box3();

    fbx.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;

      const geometry = child.geometry.clone();
      geometry.applyMatrix4(correction.clone().multiply(child.matrixWorld));
      geometry.computeBoundingBox();
      if (geometry.boundingBox) bounds.union(geometry.boundingBox);

      const sourceMaterial = Array.isArray(child.material)
        ? child.material[0]
        : child.material;
      const material = color !== undefined
        ? new THREE.MeshStandardMaterial({
            color,
            map: texture,
            roughness: 1,
            metalness: 0,
            flatShading,
            side: THREE.DoubleSide,
          })
        : sourceMaterial.clone();
      material.side = THREE.DoubleSide;
      material.wireframe = false;

      entries.push({
        key: child.uuid,
        geometry,
        material,
      });
    });

    if (!bounds.isEmpty()) {
      const center = bounds.getCenter(new THREE.Vector3());
      const alignToGround = new THREE.Matrix4().makeTranslation(
        -center.x,
        -bounds.min.y,
        -center.z,
      );
      entries.forEach(({ geometry }) => geometry.applyMatrix4(alignToGround));
    }

    return entries;
  }, [fbx, rotationX, color, texture, flatShading]);

  return (
    <InstancedPlanetObjects
      name={name}
      meshes={instancedMeshes}
      instances={instances}
      scale={scale}
      altitude={altitude}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      alignToSurfaceNormal={alignToSurfaceNormal}
    />
  );
}

interface InstancedTexturedFbxRendererProps
  extends Omit<InstancedFbxRendererProps, 'texture'> {
  texturePath: string;
}

export function InstancedTexturedFbxRenderer({
  texturePath,
  ...props
}: InstancedTexturedFbxRendererProps) {
  const loadedTexture = useLoader(TextureLoader, texturePath);
  const texture = useMemo(() => {
    loadedTexture.colorSpace = THREE.SRGBColorSpace;
    loadedTexture.magFilter = THREE.NearestFilter;
    loadedTexture.minFilter = THREE.NearestMipmapLinearFilter;
    loadedTexture.needsUpdate = true;
    return loadedTexture;
  }, [loadedTexture]);

  return <InstancedFbxRenderer {...props} texture={texture} />;
}
