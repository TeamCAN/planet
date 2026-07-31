import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { RigidBody, TrimeshCollider } from '@react-three/rapier';
import * as THREE from 'three';
import { COLLISION_GROUPS } from '@/global/constants';
import { useCameraStore } from '@/features/camera/stores/useCameraStore';
import { useCullableGeometry } from '@/features/planet/hooks/useCullableObject';
import icePlateGlsl from '@/features/graphic/shader/glsl/icePlate.glsl?raw';
import { buildIcePlateGeometry } from './icePlateGeometry';

function extractPragma(source: string, name: string): string {
  const pattern = new RegExp(`//\\s*#pragma\\s+${name}\\s*\\n([\\s\\S]*?)(?=//\\s*#pragma|$)`);
  const match = source.match(pattern);
  if (!match) {
    console.warn(`[IcePlate] shader section "${name}" not found`);
    return '';
  }
  return match[1].trim();
}

const ICE_PLATE_VERTEX_PARS = extractPragma(icePlateGlsl, 'ICE_PLATE_VERTEX_PARS');
const ICE_PLATE_VERTEX_MAIN = extractPragma(icePlateGlsl, 'ICE_PLATE_VERTEX_MAIN');
const ICE_PLATE_FRAGMENT_PARS = extractPragma(icePlateGlsl, 'ICE_PLATE_FRAGMENT_PARS');
const ICE_PLATE_ROUGHNESS = extractPragma(icePlateGlsl, 'ICE_PLATE_ROUGHNESS');
const ICE_PLATE_TRANSMISSION = extractPragma(icePlateGlsl, 'ICE_PLATE_TRANSMISSION');

const PLATE_SHOW_DISTANCE = 170;
const PLATE_RELEASE_DISTANCE = 205;
const GENERATION_DELAY_MS = 250;

interface IcePlateRendererProps {
  chunks: readonly THREE.BufferGeometry[];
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
      ref={meshRef}
      geometry={chunk.geometry}
      material={material}
      visible={false}
      receiveShadow
    />
  );
}

export function IcePlateRenderer({ chunks }: IcePlateRendererProps) {
  const sourceChunks = useMemo<SourceChunk[]>(() => chunks.map((geometry) => {
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    return {
      geometry,
      bounds: geometry.boundingSphere?.clone() ?? new THREE.Sphere(),
    };
  }), [chunks]);
  const [plateChunks, setPlateChunks] = useState<PlateChunk[]>([]);
  const material = useMemo(() => {
    const created = new THREE.MeshPhysicalMaterial({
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
    created.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\n${ICE_PLATE_VERTEX_PARS}`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\n${ICE_PLATE_VERTEX_MAIN}`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\n${ICE_PLATE_FRAGMENT_PARS}`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>\n${ICE_PLATE_ROUGHNESS}`,
        )
        .replace(
          '#include <transmissionmap_fragment>',
          `#include <transmissionmap_fragment>\n${ICE_PLATE_TRANSMISSION}`,
        );
    };
    created.customProgramCacheKey = () => 'ice-physical-v2';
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
    material.dispose();
  }, [material]);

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
