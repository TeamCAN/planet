import React from 'react';
import Geometry from '../../Geometry';
import WaterRenderer from '../../WaterRenderer';
import * as THREE from 'three';
import { useCallback, useEffect, useRef, useMemo } from 'react';
import { SnowSurfaceProvider } from './SnowSurfaceProvider';
import SnowShellRenderer from './SnowShellRenderer';
import { useCullableGeometry } from '@/features/planet/hooks/useCullableObject';
import { TerrainBiomeMaterial } from '@/features/graphic/materials/TerrainBiomeMaterial';
import { IcePlateRenderer } from '@/features/planet/ice/IcePlateRenderer';
import TerrainColliderStreamer from './TerrainColliderStreamer';
import { useProgressiveMeshCount } from '@/features/planet/hooks/useProgressiveMeshCount';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';

interface SnowyPlanetRendererProps {
  /** trimesh collider로 RigidBody에 청크를 감쌀지. 배경용으로 쓸 땐 false */
  physics?: boolean;
  /** WaterRenderer 동반 렌더 여부 */
  water?: boolean;
  /** Render the textured snow independently of terrain physics. */
  snowShell?: boolean;
  /** 물리 활성화 여부와 별개로 물 수심 색상 및 해안 포말을 렌더링할지 여부 */
  waterDepthEffects?: boolean;
  /** 물리가 없는 프리뷰에서도 얼음판을 렌더링할지 여부 */
  icePlates?: boolean;
  /** 초기 물리 충돌 타일을 준비할 지점 */
  physicsAnchor?: readonly [number, number, number];
}

export function SnowyPlanetTerrainPhysics({
  physicsAnchor,
}: Pick<SnowyPlanetRendererProps, 'physicsAnchor'>) {
  const geo = useMemo(() => new Geometry(), []);
  return (
    <>
      <SnowSurfaceProvider />
      <TerrainColliderStreamer
        tiles={geo.planetColliderTiles}
        initialAnchor={physicsAnchor}
      />
    </>
  );
}

export function SnowyPlanetIcePhysics() {
  const geo = useMemo(() => new Geometry(), []);
  const physicsAnchor = useSpawnStore((state) => state.physicsAnchor);
  return <IcePlateRenderer
    chunks={geo.snowyPlanetGeometry}
    physics
    collidersOnly
    physicsAnchor={physicsAnchor}
  />;
}

interface TerrainChunkProps {
  geometry: THREE.BufferGeometry;
  index: number;
  material: THREE.Material;
  setChunkRef: (index: number, element: THREE.Mesh | null) => void;
}

function TerrainChunkMesh({ geometry, index, material, setChunkRef }: TerrainChunkProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  useCullableGeometry(meshRef, geometry, { insideBehavior: 'show', frustumCulling: true });

  return (
    <mesh
      matrixAutoUpdate={false}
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

// Renders the snowy terrain planet as chunked meshes, optionally wrapped in physics colliders,
// plus the snow shell overlay and water
const SnowyPlanet = ({
  physics = true,
  water = true,
  snowShell = physics,
  waterDepthEffects = physics,
  icePlates = physics,
  physicsAnchor,
}: SnowyPlanetRendererProps) => {
  const geo = useMemo(() => new Geometry(), []);
  const chunks = geo.snowyPlanetGeometry;
  const meshCount = useProgressiveMeshCount(chunks.length);
  const colliderTiles = geo.planetColliderTiles;
  const terrainMaterial = useMemo(
    () => new TerrainBiomeMaterial({
      roughness: 1,
      metalness: 0.05,
    }),
    [],
  );
  const chunkRefs = useRef<(THREE.Mesh | null)[]>([]);
  const setChunkRef = useCallback((index: number, element: THREE.Mesh | null) => {
    chunkRefs.current[index] = element;
  }, []);

  useEffect(() => {
    return () => terrainMaterial.dispose();
  }, [terrainMaterial]);

  return (
    <>
      {physics && <SnowSurfaceProvider />}
      <group name="preview-terrain-meshes" userData={{ prepared: meshCount === chunks.length }}>
        {chunks.slice(0, meshCount).map((chunkGeo, index) => (
          <TerrainChunkMesh
            key={index}
            geometry={chunkGeo}
            index={index}
            material={terrainMaterial}
            setChunkRef={setChunkRef}
          />
        ))}
      </group>
      {physics && (
        <TerrainColliderStreamer tiles={colliderTiles} initialAnchor={physicsAnchor} />
      )}
      {icePlates && <IcePlateRenderer chunks={chunks} physics={physics} />}
      {snowShell && <SnowShellRenderer />}
      {water && <WaterRenderer physics={physics} depthEffects={waterDepthEffects} />}
    </>
  );
};

// Memoized public entry point to avoid rebuilding the planet geometry/mesh tree on unrelated re-renders
export default React.memo(function SnowyPlanetRenderer(props: SnowyPlanetRendererProps) {
  return <SnowyPlanet {...props} />;
});
