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
import { prepareIcePlates } from './icePlatePreparation';
import { useProgressiveMeshCount } from '@/features/planet/hooks/useProgressiveMeshCount';

const PLATE_SHOW_DISTANCE = 170;
const PLATE_RELEASE_DISTANCE = 205;
const GENERATION_DELAY_MS = 250;
const MINIATURE_PLATE_SURFACE_OFFSET = 0.24;
const MINIATURE_CRACK_COLOR = new THREE.Color('#438eae');
const MINIATURE_ICE_SIDE_COLOR = new THREE.Color('#4f9fbe');
const miniaturePlateGeometryCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry | null>();

function liftMiniaturePlate(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const color = geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
  const radial = new THREE.Vector3();
  for (let index = 0; index < position.count; index++) {
    radial.fromBufferAttribute(position, index).normalize().multiplyScalar(MINIATURE_PLATE_SURFACE_OFFSET);
    position.setXYZ(
      index,
      position.getX(index) + radial.x,
      position.getY(index) + radial.y,
      position.getZ(index) + radial.z,
    );
    if (color) {
      const red = color.getX(index);
      const green = color.getY(index);
      const blue = color.getZ(index);
      if (red > 0.98 && green > 0.98 && blue > 0.98) {
        color.setXYZ(
          index,
          MINIATURE_CRACK_COLOR.r,
          MINIATURE_CRACK_COLOR.g,
          MINIATURE_CRACK_COLOR.b,
        );
      // Colors stored in BufferAttributes are linear. The original #d8edf3 side
      // becomes roughly (0.69, 0.85, 0.90), so an sRGB-style > 0.8 test misses it.
      } else if (red > 0.62 && green > 0.78 && blue > 0.84) {
        color.setXYZ(
          index,
          MINIATURE_ICE_SIDE_COLOR.r,
          MINIATURE_ICE_SIDE_COLOR.g,
          MINIATURE_ICE_SIDE_COLOR.b,
        );
      }
    }
  }
  position.needsUpdate = true;
  if (color) color.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

interface IcePlateRendererProps {
  chunks: readonly THREE.BufferGeometry[];
  physics?: boolean;
  subtle?: boolean;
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

export function IcePlateRenderer({ chunks, physics = true, subtle = false }: IcePlateRendererProps) {
  const sourceChunks = useMemo<SourceChunk[]>(() => chunks.map((geometry) => {
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    return {
      geometry,
      bounds: geometry.boundingSphere?.clone() ?? new THREE.Sphere(),
    };
  }), [chunks]);
  const [plateChunks, setPlateChunks] = useState<PlateChunk[]>([]);
  const [preview, setPreview] = useState<{ geometries: THREE.BufferGeometry[]; ready: boolean }>({ geometries: [], ready: false });
  const previewGeometries = preview.geometries;
  const previewMeshCount = useProgressiveMeshCount(previewGeometries.length);
  useEffect(() => {
    if (physics) return;
    const controller = new AbortController();
    void prepareIcePlates(sourceChunks.map(({ geometry }) => geometry), controller.signal).then((results) => {
      if (controller.signal.aborted) return;
      const geometries = results.flatMap((geometry) => {
        if (!geometry) return [];
        if (!subtle) return [geometry];
        let lifted = miniaturePlateGeometryCache.get(geometry);
        if (!lifted) {
          lifted = liftMiniaturePlate(geometry.clone());
          miniaturePlateGeometryCache.set(geometry, lifted);
        }
        return [lifted];
      });
      setPreview({ geometries, ready: true });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) console.error('얼음판 준비 실패', error);
    });
    return () => controller.abort();
  }, [physics, sourceChunks, subtle]);
  const material = useMemo(() => {
    const created = new MeshPhysicalNodeMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: subtle ? 0.9 : 0.4,
      metalness: 0,
      ior: 1.31,
      transmission: subtle ? 0 : 0.07,
      thickness: 0.3,
      attenuationColor: new THREE.Color('#bcecf4'),
      attenuationDistance: 7,
      specularIntensity: subtle ? 0.04 : 0.46,
      specularColor: new THREE.Color('#d9f6ff'),
      clearcoat: subtle ? 0 : 0.1,
      clearcoatRoughness: subtle ? 0.7 : 0.38,
      envMapIntensity: subtle ? 0.06 : 0.62,
      flatShading: !subtle,
      side: subtle ? THREE.FrontSide : THREE.DoubleSide,
      polygonOffset: subtle,
      polygonOffsetFactor: subtle ? -1 : 0,
      polygonOffsetUnits: subtle ? -4 : 0,
    });
    const shader = createIcePlateShader(subtle);
    created.roughnessNode = shader.roughnessNode;
    created.transmissionNode = shader.transmissionNode;
    return created;
  }, [subtle]);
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
    material.dispose();
  }, [material]);

  if (!physics) {
    return (
      <group name="preview-ice-plates" userData={{ prepared: preview.ready && previewMeshCount === previewGeometries.length }}>
        {previewGeometries.slice(0, previewMeshCount).map((geometry) => (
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
