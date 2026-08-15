import { RigidBody, TrimeshCollider, type RapierCollider } from '@react-three/rapier';
import React from 'react';
import Geometry from '../../Geometry';
import WaterRenderer from '../../WaterRenderer';
import * as THREE from 'three';
import { useCallback, useEffect, useRef, useMemo, useState } from 'react';
import { SnowSurfaceProvider } from './SnowSurfaceProvider';
import SnowShellRenderer from './SnowShellRenderer';
import { COLLISION_GROUPS } from '@/global/constants';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { useCullableGeometry } from '@/features/planet/hooks/useCullableObject';
import { TerrainBiomeMaterial } from '@/features/graphic/materials/TerrainBiomeMaterial';
import { IcePlateRenderer } from '@/features/planet/ice/IcePlateRenderer';

interface SnowyPlanetRendererProps {
  /** trimesh collider로 RigidBody에 청크를 감쌀지. 배경용으로 쓸 땐 false */
  physics?: boolean;
  /** WaterRenderer 동반 렌더 여부 */
  water?: boolean;
  /** 물리가 없는 프리뷰에서도 얼음판을 렌더링할지 여부 */
  icePlates?: boolean;
}

interface TerrainChunkProps {
  geometry: THREE.BufferGeometry;
  index: number;
  material: THREE.Material;
  setChunkRef: (index: number, element: THREE.Mesh | null) => void;
}

function TerrainChunkMesh({ geometry, index, material, setChunkRef }: TerrainChunkProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  useCullableGeometry(meshRef, geometry, { insideBehavior: 'show' });

  return (
    <mesh
      ref={(element) => {
        meshRef.current = element;
        setChunkRef(index, element);
      }}
      geometry={geometry}
      material={material}
      receiveShadow
      castShadow={false}
    />
  );
}

function PhysicsTerrainChunk({
  geometry,
  index,
  material,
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
      <TerrainChunkMesh
        geometry={geometry}
        index={index}
        material={material}
        setChunkRef={setChunkRef}
      />
    </RigidBody>
  );
}

// Renders the snowy terrain planet as chunked meshes, optionally wrapped in physics colliders,
// plus the snow shell overlay and water
const SnowyPlanet = ({
  physics = true,
  water = true,
  icePlates = physics,
}: SnowyPlanetRendererProps) => {
  const geo = useMemo(() => new Geometry(), []);
  const chunks = geo.snowyPlanetGeometry;
  const terrainMaterial = useMemo(
    () => new TerrainBiomeMaterial({
      roughness: 1,
      metalness: 0.05,
      flatShading: true,
    }),
    [],
  );
  const [visibleChunkCount, setVisibleChunkCount] = useState(physics ? 1 : chunks.length);

  const chunkRefs = useRef<(THREE.Mesh | null)[]>([]);
  const confirmedChunkCount = useRef(0);
  const nextChunkFrame = useRef(0);
  const setChunkRef = useCallback((index: number, element: THREE.Mesh | null) => {
    chunkRefs.current[index] = element;
  }, []);

  useEffect(() => {
    return () => terrainMaterial.dispose();
  }, [terrainMaterial]);

  useEffect(() => {
    if (!physics) return;

    confirmedChunkCount.current = 0;
    useLoadingStore.getState().beginScenePreparation();
    if (chunks.length === 0) {
      useLoadingStore.getState().completeScenePreparation();
      return;
    }
    return () => cancelAnimationFrame(nextChunkFrame.current);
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

    nextChunkFrame.current = requestAnimationFrame(() => {
      setVisibleChunkCount(completedCount + 1);
    });
  }, [chunks.length]);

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
              material={terrainMaterial}
              setChunkRef={setChunkRef}
              onReady={handleChunkReady}
            />
          ) : (
            <TerrainChunkMesh
              key={index}
              geometry={chunkGeo}
              index={index}
              material={terrainMaterial}
              setChunkRef={setChunkRef}
            />
          )
        )}
      </group>
      {icePlates && <IcePlateRenderer chunks={chunks} physics={physics} />}
      {physics && <SnowShellRenderer />}
      {water && <WaterRenderer physics={physics} />}
    </>
  );
};

// Memoized public entry point to avoid rebuilding the planet geometry/mesh tree on unrelated re-renders
export default React.memo(function SnowyPlanetRenderer(props: SnowyPlanetRendererProps) {
  return <SnowyPlanet {...props} />;
});
