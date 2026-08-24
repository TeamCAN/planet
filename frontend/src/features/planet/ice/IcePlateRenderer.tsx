import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { RigidBody, TrimeshCollider } from '@react-three/rapier';
import * as THREE from 'three';
import { COLLISION_GROUPS } from '@/global/constants';
import { useCameraStore } from '@/features/camera/stores/useCameraStore';
import { useCullableGeometry } from '@/features/planet/hooks/useCullableObject';
import { createIcePlateShader } from '@/features/graphic/shader/tsl/icePlateShader';
import { buildIcePlateGeometry } from './icePlateGeometry';
import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';

const PLATE_SHOW_DISTANCE = 170;
const PLATE_RELEASE_DISTANCE = 205;
const GENERATION_DELAY_MS = 250;

interface IcePlateRendererProps {
  chunks: readonly THREE.BufferGeometry[];
  physics?: boolean;
}

interface PlateChunk {
  sourceIndex: number;
  geometry: THREE.BufferGeometry;
  bounds: THREE.Sphere;
  colliderVertices: Float32Array;
  colliderIndices: Uint32Array;
}

interface SourceChunk {
  geometry: THREE.BufferGeometry;
  bounds: THREE.Sphere;
}

interface IcePlateChunkMeshProps {
  chunk: PlateChunk;
  material: THREE.Material;
}

function IcePlateChunkMesh({ chunk, material }: IcePlateChunkMeshProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const distanceVisibleRef = useRef(false);
  const isEnabled = useCallback(() => {
    const basicCamera = useCameraStore.getState().basicCameraRef;
    if (!basicCamera) return false;

    const surfaceDistance = Math.max(
      0,
      basicCamera.position.distanceTo(chunk.bounds.center) - chunk.bounds.radius,
    );
    if (surfaceDistance <= PLATE_SHOW_DISTANCE) distanceVisibleRef.current = true;
    else if (surfaceDistance > PLATE_RELEASE_DISTANCE) distanceVisibleRef.current = false;
    return distanceVisibleRef.current;
  }, [chunk.bounds]);

  useCullableGeometry(meshRef, chunk.geometry, {
    insideBehavior: 'show',
    isEnabled,
  });

  return (
    <mesh
      ref={(mesh) => {
        meshRef.current = mesh;
        mesh?.layers.set(WATER_DEPTH_EXCLUDED_LAYER);
      }}
      geometry={chunk.geometry}
      material={material}
      visible={false}
      receiveShadow
    />
  );
}

interface PreviewIcePlateChunkMeshProps {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

function PreviewIcePlateChunkMesh({ geometry, material }: PreviewIcePlateChunkMeshProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  useCullableGeometry(meshRef, geometry, { insideBehavior: 'show' });

  return (
    <mesh
      ref={(mesh) => {
        meshRef.current = mesh;
        mesh?.layers.set(WATER_DEPTH_EXCLUDED_LAYER);
      }}
      geometry={geometry}
      material={material}
      receiveShadow
    />
  );
}

export function IcePlateRenderer({ chunks, physics = true }: IcePlateRendererProps) {
  const sourceChunks = useMemo<SourceChunk[]>(() => chunks.map((geometry) => {
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    return {
      geometry,
      bounds: geometry.boundingSphere?.clone() ?? new THREE.Sphere(),
    };
  }), [chunks]);
  const [plateChunks, setPlateChunks] = useState<PlateChunk[]>([]);
  const previewGeometries = useMemo(() => {
    if (physics) return [];
    return sourceChunks.flatMap(({ geometry }) => {
      const previewGeometry = buildIcePlateGeometry(geometry);
      return previewGeometry ? [previewGeometry] : [];
    });
  }, [physics, sourceChunks]);
  const material = useMemo(() => {
    const created = new MeshPhysicalNodeMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.4,
      metalness: 0,
      ior: 1.31,
      transmission: 0.07,
      thickness: 0.3,
      attenuationColor: new THREE.Color('#bcecf4'),
      attenuationDistance: 7,
      specularIntensity: 0.46,
      specularColor: new THREE.Color('#d9f6ff'),
      clearcoat: 0.1,
      clearcoatRoughness: 0.38,
      envMapIntensity: 0.62,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    const shader = createIcePlateShader();
    created.roughnessNode = shader.roughnessNode;
    created.transmissionNode = shader.transmissionNode;
    return created;
  }, []);
  const plateChunksRef = useRef<PlateChunk[]>([]);
  const generatedIndicesRef = useRef(new Set<number>());
  const generationPendingRef = useRef(false);
  const generationEpochRef = useRef(0);
  const generationReadyAtRef = useRef(Number.POSITIVE_INFINITY);

  useEffect(() => {
    plateChunksRef.current = plateChunks;
  }, [plateChunks]);

  useEffect(() => {
    generationReadyAtRef.current = performance.now() + GENERATION_DELAY_MS;
  }, []);

  useFrame(() => {
    if (!physics) return;
    const basicCamera = useCameraStore.getState().basicCameraRef;
    if (!basicCamera) return;

    if (generationPendingRef.current || performance.now() < generationReadyAtRef.current) return;

    let nearestIndex = -1;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < sourceChunks.length; index++) {
      if (generatedIndicesRef.current.has(index)) continue;
      const bounds = sourceChunks[index].bounds;
      const centerDistance = basicCamera.position.distanceTo(bounds.center);
      const surfaceDistance = Math.max(0, centerDistance - bounds.radius);
      if (surfaceDistance <= PLATE_RELEASE_DISTANCE && centerDistance < nearestDistance) {
        nearestIndex = index;
        nearestDistance = centerDistance;
      }
    }

    if (nearestIndex < 0) return;
    generatedIndicesRef.current.add(nearestIndex);
    generationPendingRef.current = true;
    const epoch = generationEpochRef.current;
    const source = sourceChunks[nearestIndex];
    window.setTimeout(() => {
      const geometry = buildIcePlateGeometry(source.geometry);
      if (epoch !== generationEpochRef.current) {
        geometry?.dispose();
        return;
      }
      if (geometry?.boundingSphere) {
        const colliderVertices = geometry.getAttribute('position').array as Float32Array;
        const colliderIndices = new Uint32Array(colliderVertices.length / 3);
        for (let index = 0; index < colliderIndices.length; index++) colliderIndices[index] = index;
        setPlateChunks((current) => [...current, {
          sourceIndex: nearestIndex,
          geometry,
          bounds: geometry.boundingSphere!.clone(),
          colliderVertices,
          colliderIndices,
        }]);
      }
      generationPendingRef.current = false;
    }, 0);
  });

  useEffect(() => () => {
    generationEpochRef.current += 1;
    for (const chunk of plateChunksRef.current) chunk.geometry.dispose();
    for (const geometry of previewGeometries) geometry.dispose();
    material.dispose();
  }, [material, previewGeometries]);

  if (!physics) {
    return (
      <group name="preview-ice-plates">
        {previewGeometries.map((geometry) => (
          <PreviewIcePlateChunkMesh
            key={geometry.uuid}
            geometry={geometry}
            material={material}
          />
        ))}
      </group>
    );
  }

  return (
    <group>
      {plateChunks.map((chunk) => (
        <RigidBody
          key={`${chunk.sourceIndex}-${chunk.geometry.uuid}`}
          type="fixed"
          colliders={false}
          collisionGroups={COLLISION_GROUPS.GROUND}
        >
          <TrimeshCollider args={[chunk.colliderVertices, chunk.colliderIndices]} />
          <IcePlateChunkMesh chunk={chunk} material={material} />
        </RigidBody>
      ))}
    </group>
  );
}
