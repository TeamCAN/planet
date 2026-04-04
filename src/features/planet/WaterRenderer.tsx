import { planetSettings } from './constants';
import { WaterMaterial } from '../graphic/materials/WaterMaterial';'@/features/graphic/materials/WaterMaterial';
import { useFrame } from '@react-three/fiber';
import React from 'react';
import * as THREE from 'three';
import { BallCollider, RigidBody } from '@react-three/rapier';
import { useCameraStore } from '../camera/stores/useCameraStore';
import { UnderwaterFog } from './UnderwaterFog';

const _waterRadius = planetSettings.radius - 12;
const _waterSensorBias = 0.6;

const Water = () => {
  const waterRef = React.useRef<THREE.ShaderMaterial>(null);
  const cameraStore = useCameraStore();

  useFrame((state) => {
    if (waterRef.current) {
      waterRef.current.uniforms.uTime.value = state.clock.getElapsedTime();
    }

    console.log(cameraStore.isUnderWater);
  });


  return (
    <>
      <UnderwaterFog isUnderwater={cameraStore.isUnderWater} />
      <RigidBody
        type="dynamic"
        gravityScale={0}
        name="waterCollider"
        colliders={false}
        onIntersectionEnter={(e)=>{if(e.other.rigidBodyObject?.name === "playerCamera") cameraStore.setIsUnderWater(true);}}
        onIntersectionExit={(e)=>{if(e.other.rigidBodyObject?.name === "playerCamera") cameraStore.setIsUnderWater(false);}}
      >
        <BallCollider args={[_waterRadius - _waterSensorBias]} sensor={true} />
        <mesh receiveShadow>
          <sphereGeometry args={[_waterRadius, 32, 32]} />
          <WaterMaterial ref={waterRef} transparent={true} side={2} />
        </mesh>
      </RigidBody>
    </>
  );
};

export default function WaterRenderer() {
  return <Water />;
}