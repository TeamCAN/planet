import { useFrame, useThree } from '@react-three/fiber';
import { useRef, useEffect } from 'react';
import * as THREE from 'three';

export const UnderwaterFog = ({ isUnderwater }: { isUnderwater: boolean }) => {
  const { scene } = useThree();
  const targetFar = useRef(40);

  useEffect(() => {
  if (isUnderwater) {
    scene.fog = new THREE.Fog('#007f90', 1, 40);
  } else {
    scene.fog = null;
  }
  
  return () => {
    scene.fog = null;
  };
}, [isUnderwater, scene]);

  useFrame((_, delta) => {
    if (!scene.fog) return;
    const fog = scene.fog as THREE.Fog;

    fog.far = THREE.MathUtils.lerp(fog.far, targetFar.current, delta * 60);
  });

  return null;
};