import { useEffect, useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { VEGETATION_RENDER_LAYER } from '@/features/planet/renderLayers';

const MODEL_PATHS = [
  '/assets/models/tree/Tree_Winter_001.fbx',
  '/assets/models/tree/Tree_Winter_006.fbx',
  '/assets/models/tree/Tree_Winter_014.fbx',
  '/assets/models/winter/Bush_winter_003.fbx',
  '/assets/models/winter/Snowman.fbx',
] as const;

const TEXTURE_PATHS = [
  '/assets/textures/tree/T_Tree_winter.png',
  '/assets/models/winter/T_Bush_winter.png',
  '/assets/models/winter/Snowman.png',
];

export interface EntryFbxPlacement {
  readonly id: string;
  readonly modelIndex: number;
  readonly position: readonly [number, number, number];
  readonly normal: readonly [number, number, number];
  readonly height: number;
  readonly rotation: number;
}

interface EntryFbxDecorProps {
  readonly placements: readonly EntryFbxPlacement[];
}

function prepareModel(source: THREE.Group, texture: THREE.Texture) {
  const model = source.clone(true);
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3());
  const height = Math.max(0.001, bounds.max.y - bounds.min.y);
  const materials: THREE.Material[] = [];
  texture.colorSpace = THREE.SRGBColorSpace;

  model.position.set(-center.x, -bounds.min.y, -center.z);
  model.traverse((child) => {
    child.layers.enable(VEGETATION_RENDER_LAYER);
    if (!(child instanceof THREE.Mesh)) return;
    // These FBX files contain gray Phong placeholders, including trees without
    // any texture reference. Bind the bundled UV atlas instead of that placeholder.
    const convert = (original: THREE.Material) => {
      const material = new THREE.MeshStandardMaterial({
        name: original.name,
        map: texture,
        color: '#ffffff',
        roughness: 0.95,
        metalness: 0,
        side: original.side,
        flatShading: true,
      });
      materials.push(material);
      return material;
    };
    child.material = Array.isArray(child.material) ? child.material.map(convert) : convert(child.material);
    child.castShadow = true;
    child.receiveShadow = true;
  });

  return { model, height, materials };
}

export default function EntryFbxDecor({ placements }: EntryFbxDecorProps) {
  const sources = useLoader(FBXLoader, [...MODEL_PATHS]);
  const textures = useLoader(THREE.TextureLoader, TEXTURE_PATHS);
  const preparedModels = useMemo(() => sources.map((source, index) =>
    prepareModel(source, textures[index < 3 ? 0 : index === 3 ? 1 : 2]),
  ), [sources, textures]);
  useEffect(() => () => {
    preparedModels.forEach(prepared => prepared.materials.forEach(material => material.dispose()));
  }, [preparedModels]);

  const instances = useMemo(() => placements.map((placement) => {
    const prepared = preparedModels[placement.modelIndex];
    if (!prepared) return null;

    const normal = new THREE.Vector3(...placement.normal).normalize();
    const surfaceRotation = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      normal,
    );
    const twist = new THREE.Quaternion().setFromAxisAngle(normal, placement.rotation);
    const quaternion = twist.multiply(surfaceRotation);

    return {
      ...placement,
      object: prepared.model.clone(true),
      quaternion,
      scale: placement.height / prepared.height,
    };
  }).filter((instance) => instance !== null), [placements, preparedModels]);

  return (
    <group name="entry-fbx-decor" dispose={null}>
      {instances.map((instance) => (
        <group
          key={instance.id}
          position={instance.position}
          quaternion={instance.quaternion}
          scale={instance.scale}
        >
          <primitive object={instance.object} />
        </group>
      ))}
    </group>
  );
}

useLoader.preload(FBXLoader, [...MODEL_PATHS]);
