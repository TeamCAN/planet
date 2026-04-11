import { useRef } from 'react';
import { RigidBody } from '@react-three/rapier';
import Geometry from './Geometry';
import * as THREE from 'three';
import WaterRenderer from './WaterRenderer';

const SnowyPlanet = () => {
  const meshRef = useRef<THREE.Mesh>(null);
  const geo = new Geometry();

  return (
    <>
      <RigidBody type="fixed" position={[0, 0, 0]} colliders={"trimesh"}>
        <mesh ref={meshRef} geometry={geo.snowyPlanetGeometry} receiveShadow castShadow>
          <meshStandardMaterial 
            color="#efefef" 
            roughness={1} 
            metalness={0.3} 
            flatShading={true}
            emissive={"#ffffff"}
            emissiveIntensity={0.1}
          />
        </mesh>
      </RigidBody>
      <WaterRenderer />
    </>
  );
};

export default function SnowyPlanetRenderer() {
  return <SnowyPlanet />;
}