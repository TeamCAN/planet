import { RigidBody, TrimeshCollider, type RapierCollider } from '@react-three/rapier';
import { useFrame } from '@react-three/fiber';
import React from 'react';
import Geometry from '../Geometry';
import WaterRenderer from '../WaterRenderer';
import * as THREE from 'three';
import { useCallback, useEffect, useRef, useMemo, useState } from 'react';
import { planetSettings } from '../constants';
import { useChunkOcclusionCulling } from '../hooks/useChunkOcclusionCulling';
import { SnowSurfaceProvider, SnowShellRenderer } from '@/features/planet/snow';
import { COLLISION_GROUPS } from '@/global/constants';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';

const PLANET_MIN_RADIUS = planetSettings.radius + planetSettings.seaLevel;

interface SnowyPlanetRendererProps {
  /** trimesh collider로 RigidBody에 청크를 감쌀지. 배경용으로 쓸 땐 false */
  physics?: boolean;
  /** WaterRenderer 동반 렌더 여부 */
  water?: boolean;
}

interface TerrainChunkProps {
  geometry: THREE.BufferGeometry;
  index: number;
  setChunkRef: (index: number, element: THREE.Mesh | null) => void;
}

function TerrainChunkMesh({ geometry, index, setChunkRef }: TerrainChunkProps) {
  return (
    <mesh
      ref={(element) => setChunkRef(index, element)}
      geometry={geometry}
      receiveShadow
      castShadow
    >
      <meshStandardMaterial
        vertexColors
        roughness={1}
        metalness={0.05}
        flatShading
      />
    </mesh>
  );
}

function PhysicsTerrainChunk({
  geometry,
  index,
  setChunkRef,
  onReady,
}: TerrainChunkProps & { onReady: (index: number) => void }) {
  const position = geometry.getAttribute('position');
  const colliderIndices = useMemo(() => {
    const geometryIndex = geometry.getIndex();
    if (geometryIndex) return geometryIndex.array;

    const indices = new Uint32Array(position.count);
    for (let i = 0; i < indices.length; i += 1) indices[i] = i;
    return indices;
  }, [geometry, position.count]);
  const isReadyQueued = useRef(false);
  const handleColliderRef = useCallback((collider: RapierCollider | null) => {
    if (!collider || isReadyQueued.current) return;
    isReadyQueued.current = true;
    queueMicrotask(() => onReady(index));
  }, [index, onReady]);

  return (
    <RigidBody type="fixed" colliders={false} collisionGroups={COLLISION_GROUPS.GROUND}>
      <TrimeshCollider
        ref={handleColliderRef}
        args={[position.array, colliderIndices]}
      />
      <TerrainChunkMesh geometry={geometry} index={index} setChunkRef={setChunkRef} />
    </RigidBody>
  );
}

// Renders the snowy terrain planet as chunked meshes, optionally wrapped in physics colliders,
// plus the snow shell overlay and water
const SnowyPlanet = ({ physics = true, water = true }: SnowyPlanetRendererProps) => {
  const geo = useMemo(() => new Geometry(), []);
  const chunks = geo.snowyPlanetGeometry;
  const [visibleChunkCount, setVisibleChunkCount] = useState(physics ? 1 : chunks.length);

  const chunkRefs = useRef<(THREE.Mesh | null)[]>([]);
  const confirmedChunkCount = useRef(0);
  const pendingVisibleChunkCount = useRef<number | null>(null);
  const setChunkRef = useCallback((index: number, element: THREE.Mesh | null) => {
    chunkRefs.current[index] = element;
  }, []);

  useEffect(() => {
    if (!physics) return;

    confirmedChunkCount.current = 0;
    useLoadingStore.getState().beginScenePreparation();
    if (chunks.length === 0) {
      useLoadingStore.getState().completeScenePreparation();
      return;
    }
  }, [chunks, physics]);

  const handleChunkReady = useCallback((index: number) => {
    if (index !== confirmedChunkCount.current) return;

    const completedCount = index + 1;
    confirmedChunkCount.current = completedCount;
    useLoadingStore.getState().setSceneProgress(completedCount / chunks.length * 100);

    if (completedCount >= chunks.length) {
      useLoadingStore.getState().completeScenePreparation();
      return;
    }

    pendingVisibleChunkCount.current = completedCount + 1;
  }, [chunks.length]);

  const updateOcclusion = useChunkOcclusionCulling({
    chunks,
    chunkRefs,
    occluderRadius: PLANET_MIN_RADIUS,
    insideBehavior: 'show',
  });

  // Only run occlusion culling when physics is enabled (i.e. this is the "real" active planet, not a background copy)
  useFrame(({ camera }) => {
    if(physics)
      updateOcclusion(camera);
  });

  useFrame(() => {
    const nextCount = pendingVisibleChunkCount.current;
    if (nextCount == null) return;
    pendingVisibleChunkCount.current = null;
    setVisibleChunkCount(nextCount);
  }, 2);

  return (
    <>
      {physics && <SnowSurfaceProvider />}
      <group>
        {chunks.slice(0, visibleChunkCount).map((chunkGeo, index) =>
          physics ? (
            <PhysicsTerrainChunk
              key={index}
              geometry={chunkGeo}
              index={index}
              setChunkRef={setChunkRef}
              onReady={handleChunkReady}
            />
          ) : (
            <TerrainChunkMesh
              key={index}
              geometry={chunkGeo}
              index={index}
              setChunkRef={setChunkRef}
            />
          )
        )}
      </group>
      {physics && <SnowShellRenderer />}
      {water && <WaterRenderer physics={physics} />}
    </>
  );
};

// Memoized public entry point to avoid rebuilding the planet geometry/mesh tree on unrelated re-renders
export default React.memo(function SnowyPlanetRenderer(props: SnowyPlanetRendererProps) {
  return <SnowyPlanet {...props} />;
});
