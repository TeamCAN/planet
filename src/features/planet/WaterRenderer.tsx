import { planetSettings } from './constants';
import { WaterMaterial } from '../graphic/materials/WaterMaterial';'@/features/graphic/materials/WaterMaterial';
import { useFrame } from '@react-three/fiber';
import React from 'react';
import * as THREE from 'three';

const Water = () => {
  const waterRef = React.useRef<THREE.ShaderMaterial>(null);

  useFrame((state) => {
    if (waterRef.current) {
      waterRef.current.uniforms.uTime.value = state.clock.getElapsedTime();
    }
  });


  return (
    <>
      <mesh receiveShadow>
        <sphereGeometry args={[planetSettings.radius - 15, 32, 32]} />
        <WaterMaterial ref={waterRef} transparent={true} side={0} />
      </mesh>
    </>
  );
};

export default function WaterRenderer() {
  return <Water />;
}