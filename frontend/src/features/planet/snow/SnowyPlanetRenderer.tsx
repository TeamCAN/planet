import { RigidBody } from '@react-three/rapier';
import { useFrame } from '@react-three/fiber';
import React from 'react';
import Geometry from '../Geometry';
import WaterRenderer from '../WaterRenderer';
import * as THREE from 'three';
import { useRef, useMemo } from 'react';
import { planetSettings } from '../constants';
import { useChunkOcclusionCulling } from '../hooks/useChunkOcclusionCulling';
import { SnowSurfaceProvider, SnowShellRenderer } from '@/features/planet/snow';

const PLANET_MIN_RADIUS = planetSettings.radius + planetSettings.seaLevel;

interface SnowyPlanetRendererProps {
  /** trimesh collider로 RigidBody에 청크를 감쌀지. 배경용으로 쓸 땐 false */
  physics?: boolean;
  /** WaterRenderer 동반 렌더 여부 */
  water?: boolean;
}

const SnowyPlanet = ({ physics = true, water = true }: SnowyPlanetRendererProps) => {
  const geo = useMemo(() => new Geometry(), []);
  const chunks = geo.snowyPlanetGeometry;

  const chunkRefs = useRef<(THREE.Mesh | null)[]>([]);

  const updateOcclusion = useChunkOcclusionCulling({
    chunks,
    chunkRefs,
    occluderRadius: PLANET_MIN_RADIUS,
    insideBehavior: 'show',
  });

  useFrame(({ camera }) => {
    if(physics)
      updateOcclusion(camera);
  });

  const chunkMesh = (chunkGeo: THREE.BufferGeometry, index: number) => (
    <mesh
      ref={(el) => { chunkRefs.current[index] = el; }}
      geometry={chunkGeo}
      receiveShadow
      castShadow
    >
      <meshStandardMaterial
        vertexColors
        roughness={1}
        metalness={0.05}
        flatShading={true}
      />
    </mesh>
  );

  return (
    <>
      {physics && <SnowSurfaceProvider />}
      <group>
        {chunks.map((chunkGeo, index) =>
          physics ? (
            <RigidBody key={index} type="fixed" colliders="trimesh">
              {chunkMesh(chunkGeo, index)}
            </RigidBody>
          ) : (
            <React.Fragment key={index}>{chunkMesh(chunkGeo, index)}</React.Fragment>
          )
        )}
      </group>
      {physics && <SnowShellRenderer />}
      {water && <WaterRenderer physics={physics} fog={physics} />}
    </>
  );
};

export default React.memo(function SnowyPlanetRenderer(props: SnowyPlanetRendererProps) {
  return <SnowyPlanet {...props} />;
});
