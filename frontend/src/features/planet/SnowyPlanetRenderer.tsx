import { useRef } from 'react';
import { RigidBody } from '@react-three/rapier';
import Geometry from './Geometry';
import * as THREE from 'three';
import WaterRenderer from './WaterRenderer';

interface SnowyPlanetRendererProps {
  physics?: boolean;
  water?: boolean;
}

const SnowyPlanet = ({ physics = true, water = true }: SnowyPlanetRendererProps) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const geo = new Geometry();

  const planetMesh = (
    <mesh ref={meshRef} geometry={geo.snowyPlanetGeometry} receiveShadow castShadow>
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
      {physics ? (
        <RigidBody type="fixed" position={[0, 0, 0]} colliders={"trimesh"}>
          {planetMesh}
        </RigidBody>
      ) : (
        planetMesh
      )}
      {water && <WaterRenderer physics={physics} fog={physics} />}
    </>
  );
};

export default function SnowyPlanetRenderer(props: SnowyPlanetRendererProps) {
  return <SnowyPlanet {...props} />;
}
