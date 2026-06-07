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

const SnowyPlanet = () => {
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
    updateOcclusion(camera);
  });

  return (
    <>
      <SnowSurfaceProvider />
      <group>
        {chunks.map((chunkGeo, index) => (
          <RigidBody
            key={index}
            type="fixed"
            colliders="trimesh"
          >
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
          </RigidBody>
        ))}
      </group>
      <SnowShellRenderer />
      <WaterRenderer />
    </>
  );
};

export default React.memo(function SnowyPlanetRenderer() {
  return <SnowyPlanet />;
}
);
