import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { RigidBody, TrimeshCollider, type RapierCollider } from '@react-three/rapier';
import * as THREE from 'three';
import { COLLISION_GROUPS } from '@/global/constants';
import { useCameraStore } from '@/features/camera/stores/useCameraStore';
import { useCullableGeometry } from '@/features/planet/hooks/useCullableObject';
import { createIcePlateShader } from '@/features/graphic/shader/tsl/icePlateShader';
import { IcePlateRuntimeWorker } from './icePlateRuntimeWorker';
import { IcePlateResidency } from './IcePlateResidency';
import { StaticSphereIndex } from '@/global/utils/staticSphereIndex';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';
import { getPreparedIcePlate, prepareIcePlates } from './icePlatePreparation';
import { useProgressiveMeshCount } from '@/features/planet/hooks/useProgressiveMeshCount';
import { planetSettings } from '@/features/planet/constants';

const PLATE_SHOW_DISTANCE = 170;
const PLATE_RELEASE_DISTANCE = 205;
const GENERATION_DELAY_MS = 250;
const MINIATURE_PLATE_SURFACE_OFFSET = 0.24;
const miniaturePlateGeometryCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry | null>();

function liftMiniaturePlate(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const radial = new THREE.Vector3();
  for (let index = 0; index < position.count; index++) {
    radial.fromBufferAttribute(position, index).normalize().multiplyScalar(MINIATURE_PLATE_SURFACE_OFFSET);
    position.setXYZ(
      index,
      position.getX(index) + radial.x,
      position.getY(index) + radial.y,
      position.getZ(index) + radial.z,
    );
  }
  position.needsUpdate = true;
  geometry.computeBoundingSphere();
  return geometry;
}

interface IcePlateRendererProps {
  chunks: readonly THREE.BufferGeometry[];
  physics?: boolean;
  subtle?: boolean;
  collidersOnly?: boolean;
  physicsAnchor?: readonly [number, number, number];
}

interface PlateChunk {
  sourceIndex: number;
  geometry: THREE.BufferGeometry;
  bounds: THREE.Sphere;
  colliderVertices: Float32Array;
  colliderIndices: Uint32Array;
  ownsGeometry: boolean;
}

interface SourceChunk {
  geometry: THREE.BufferGeometry;
  bounds: THREE.Sphere;
}

function createPlateChunk(geometry: THREE.BufferGeometry | null, sourceIndex: number, ownsGeometry: boolean): PlateChunk | null {
  if (!geometry?.boundingSphere) return null;
  const colliderVertices = geometry.getAttribute('position').array as Float32Array;
  const colliderIndices = new Uint32Array(colliderVertices.length / 3);
  for (let index = 0; index < colliderIndices.length; index++) colliderIndices[index] = index;
  return {
    sourceIndex,
    geometry,
    bounds: geometry.boundingSphere.clone(),
    colliderVertices,
    colliderIndices,
    ownsGeometry,
  };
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
    frustumCulling: true,
  });

  return (
    <mesh
      matrixAutoUpdate={false}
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
  useCullableGeometry(meshRef, geometry, { insideBehavior: 'show', frustumCulling: true });

  return (
    <mesh
      matrixAutoUpdate={false}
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

export function IcePlateRenderer({
  chunks,
  physics = true,
  subtle = false,
  collidersOnly = false,
  physicsAnchor,
}: IcePlateRendererProps) {
  const loadedSnowTexture = useTexture('/assets/textures/snow/snow-surface.png');
  const snowTexture = useMemo(() => {
    const texture = loadedSnowTexture.clone();
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.MirroredRepeatWrapping;
    texture.wrapT = THREE.MirroredRepeatWrapping;
    texture.needsUpdate = true;
    return texture;
  }, [loadedSnowTexture]);
  useEffect(() => () => snowTexture.dispose(), [snowTexture]);
  const sourceChunks = useMemo<SourceChunk[]>(() => chunks.map((geometry) => {
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    return {
      geometry,
      bounds: geometry.boundingSphere?.clone() ?? new THREE.Sphere(),
    };
  }), [chunks]);
  const runtimeWorker = useMemo(() => new IcePlateRuntimeWorker(chunks), [chunks]);
  const sourceIndex = useMemo(() => new StaticSphereIndex(sourceChunks.map((source, index) => ({ ...source, index })), source => source.bounds), [sourceChunks]);
  const nearbySources = useRef<{ index: number; bounds: THREE.Sphere; geometry: THREE.BufferGeometry }[]>([]);
  const [plateChunks, setPlateChunks] = useState<PlateChunk[]>([]);
  // Residency only needs bounds/IDs. Passing the full collider buffers makes
  // React's dev prop-change records enumerate hundreds of thousands of values
  // whenever nearby chunks are added/evicted.
  const residentChunks = useMemo(() => plateChunks.map(({ sourceIndex, bounds }) => ({ sourceIndex, bounds })), [plateChunks]);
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
      roughness: subtle ? 0.82 : 0.22,
      metalness: 0,
      ior: 1.31,
      transmission: 0,
      specularIntensity: subtle ? 0.04 : 0.35,
      specularColor: new THREE.Color('#d9f6ff'),
      clearcoat: 0,
      envMapIntensity: subtle ? 0.06 : 0.7,
      flatShading: false,
      side: THREE.DoubleSide,
      polygonOffset: subtle,
      polygonOffsetFactor: subtle ? -1 : 0,
      polygonOffsetUnits: subtle ? -4 : 0,
    });
    const shader = createIcePlateShader(subtle, snowTexture);
    created.colorNode = shader.colorNode;
    created.roughnessNode = shader.roughnessNode;
    created.normalNode = shader.normalNode;
    return created;
  }, [snowTexture, subtle]);
  const plateChunksRef = useRef<PlateChunk[]>([]);
  const generatedIndicesRef = useRef(new Set<number>());
  const generationPendingRef = useRef(false);
  const generationEpochRef = useRef(0);
  const generationReadyAtRef = useRef(Number.POSITIVE_INFINITY);
  const [preparedAnchor, setPreparedAnchor] = useState<{ key: string; source: SourceChunk[] } | null>(null);
  const [requiredColliderIds, setRequiredColliderIds] = useState<number[]>([]);
  const [readyColliderIds, setReadyColliderIds] = useState<ReadonlySet<number>>(new Set());
  const anchorKey = physicsAnchor?.join(',') ?? '';

  useEffect(() => {
    generatedIndicesRef.current.clear();
    plateChunksRef.current = [];
    const epochState = generationEpochRef;
    const epoch = epochState.current;
    queueMicrotask(() => {
      if (epoch !== epochState.current) return;
      setPlateChunks([]);
      setReadyColliderIds(new Set());
    });
    generationPendingRef.current = false;
    return () => {
      epochState.current++;
      runtimeWorker.dispose();
      for (const chunk of plateChunksRef.current) if (chunk.ownsGeometry) chunk.geometry.dispose();
      plateChunksRef.current = [];
    };
  }, [runtimeWorker]);

  const generateChunk = useCallback(async (index: number) => {
    const prepared = getPreparedIcePlate(sourceChunks[index].geometry);
    const geometry = prepared === undefined ? await runtimeWorker.generate(sourceChunks[index].geometry) : prepared;
    return createPlateChunk(geometry, index, prepared === undefined);
  }, [runtimeWorker, sourceChunks]);

  useEffect(() => {
    if (!physics || !anchorKey) return;
    let cancelled = false;
    const epochState = generationEpochRef;
    const epoch = epochState.current;
    const coordinates = anchorKey.split(',').map(Number);
    const anchor = new THREE.Vector3(coordinates[0], coordinates[1], coordinates[2]).normalize().multiplyScalar(planetSettings.radius);
    const nearby = sourceIndex.query(anchor, 8, [])
      .map((source) => ({ index: source.index, distance: Math.max(0, anchor.distanceTo(source.bounds.center) - source.bounds.radius) }))
      .sort((a, b) => a.distance - b.distance);
    generationPendingRef.current = true;
    void (async () => {
      for (const { index } of nearby) {
        if (cancelled || epoch !== generationEpochRef.current) return;
        if (generatedIndicesRef.current.has(index)) continue;
        const chunk = await generateChunk(index);
        if (cancelled || epoch !== generationEpochRef.current) {
          if (chunk?.ownsGeometry) chunk.geometry.dispose();
          return;
        }
        generatedIndicesRef.current.add(index);
        if (chunk) {
          plateChunksRef.current = [...plateChunksRef.current, chunk];
          setPlateChunks(plateChunksRef.current);
        }
      }
      if (cancelled) return;
      const nearbyIds = new Set(nearby.map(({ index }) => index));
      setRequiredColliderIds(plateChunksRef.current.filter(chunk => nearbyIds.has(chunk.sourceIndex)).map(chunk => chunk.sourceIndex));
      setPreparedAnchor({ key: anchorKey, source: sourceChunks });
    })().catch((error: unknown) => {
      if (!cancelled) console.error('얼음판 런타임 준비 실패', error);
    }).finally(() => { if (!cancelled && epoch === generationEpochRef.current) generationPendingRef.current = false; });
    return () => { cancelled = true; epochState.current++; runtimeWorker.dispose(); generationPendingRef.current = false; };
  }, [anchorKey, physics, sourceChunks, sourceIndex, generateChunk, runtimeWorker]);

  useEffect(() => {
    generationReadyAtRef.current = performance.now() + GENERATION_DELAY_MS;
  }, []);

  const searchElapsed = useRef(0);
  useFrame((_, delta) => {
    searchElapsed.current += delta;
    if (searchElapsed.current < 0.1) return;
    searchElapsed.current = 0;
    if (!physics) return;
    if (requiredColliderIds.length && preparedAnchor?.key === anchorKey && preparedAnchor.source === sourceChunks
      && useLoadingStore.getState().playerSpawnStatus === 'ready' && requiredColliderIds.every(id => readyColliderIds.has(id))) setRequiredColliderIds([]);
    const basicCamera = useCameraStore.getState().basicCameraRef;
    if (!basicCamera) return;

    if (generationPendingRef.current || performance.now() < generationReadyAtRef.current) return;

    let nearestIndex = -1;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const source of sourceIndex.query(basicCamera.position, PLATE_RELEASE_DISTANCE, nearbySources.current)) {
      const index = source.index;
      if (generatedIndicesRef.current.has(index)) continue;
      const bounds = source.bounds;
      const centerDistance = basicCamera.position.distanceTo(bounds.center);
      const surfaceDistance = Math.max(0, centerDistance - bounds.radius);
      if (surfaceDistance <= PLATE_RELEASE_DISTANCE && centerDistance < nearestDistance) {
        nearestIndex = index;
        nearestDistance = centerDistance;
      }
    }

    if (nearestIndex < 0) return;
    generationPendingRef.current = true;
    const epoch = generationEpochRef.current;
    void generateChunk(nearestIndex).then((chunk) => {
      if (epoch !== generationEpochRef.current) {
        if (chunk?.ownsGeometry) chunk.geometry.dispose();
        return;
      }
      generatedIndicesRef.current.add(nearestIndex);
      if (chunk) {
        plateChunksRef.current = [...plateChunksRef.current, chunk];
        setPlateChunks(plateChunksRef.current);
      }
    }).catch((error: unknown) => {
      if (epoch === generationEpochRef.current) {
        generatedIndicesRef.current.delete(nearestIndex);
        generationReadyAtRef.current = performance.now() + 1000;
        console.error('얼음판 런타임 생성 실패', error);
      }
    }).finally(() => { if (epoch === generationEpochRef.current) generationPendingRef.current = false; });
  });

  useEffect(() => () => material.dispose(), [material]);

  const handleColliderReady = useCallback((sourceIndex: number, collider: RapierCollider | null) => {
    if (!collider) return;
    queueMicrotask(() => {
      if (collider.isValid()) setReadyColliderIds((current) => (
        current.has(sourceIndex) ? current : new Set([...current, sourceIndex])
      ));
    });
  }, []);

  const evictChunks = useCallback((indices: number[]) => {
    const evicted = new Set(indices);
    const removed = plateChunksRef.current.filter(chunk => evicted.has(chunk.sourceIndex));
    plateChunksRef.current = plateChunksRef.current.filter(chunk => !evicted.has(chunk.sourceIndex));
    for (const id of evicted) generatedIndicesRef.current.delete(id);
    setPlateChunks(plateChunksRef.current);
    setReadyColliderIds(current => new Set([...current].filter(id => !evicted.has(id))));
    // React의 collider·mesh 해제 후 소유 geometry 해제
    requestAnimationFrame(() => { for (const chunk of removed) if (chunk.ownsGeometry) chunk.geometry.dispose(); });
  }, []);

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
    <group name={collidersOnly ? 'ice-plate-colliders' : undefined}
      userData={{
        prepared: !collidersOnly || (
          preparedAnchor?.key === anchorKey && preparedAnchor.source === sourceChunks
          && requiredColliderIds.every((id) => readyColliderIds.has(id))
        ),
      }}>
      <IcePlateResidency chunks={residentChunks} pinned={requiredColliderIds} onEvict={evictChunks} />
      {plateChunks.map((chunk) => (
        <RigidBody
          key={`${chunk.sourceIndex}-${chunk.geometry.uuid}`}
          type="fixed"
          colliders={false}
          collisionGroups={COLLISION_GROUPS.GROUND}
        >
          <TrimeshCollider
            ref={(collider) => handleColliderReady(chunk.sourceIndex, collider)}
            args={[chunk.colliderVertices, chunk.colliderIndices]}
            collisionGroups={COLLISION_GROUPS.GROUND}
          />
          {!collidersOnly && <IcePlateChunkMesh chunk={chunk} material={material} />}
        </RigidBody>
      ))}
    </group>
  );
}
