import { useFrame, useThree } from '@react-three/fiber';
import { useRef, useEffect } from 'react';
import * as THREE from 'three';
import { snowGlobePalette } from '@/features/graphic/visualPalette';

// Applies a blue-ish scene fog while the camera/player is underwater, and removes it otherwise
export const UnderwaterFog = ({ isUnderwater }: { isUnderwater: boolean }) => {
  const { scene } = useThree();
  const targetFar = useRef(40);

  // Toggle scene fog on/off based on underwater state, cleaning up on unmount or state change
  useEffect(() => {
  if (isUnderwater) {
    scene.fog = new THREE.Fog(snowGlobePalette.underwaterFog, 1, 40);
  } else {
    scene.fog = null;
  }

  return () => {
    scene.fog = null;
  };
}, [isUnderwater, scene]);

  // Smoothly interpolate the fog's far distance toward the target each frame
  useFrame((_, delta) => {
    if (!scene.fog) return;
    const fog = scene.fog as THREE.Fog;

    fog.far = THREE.MathUtils.lerp(fog.far, targetFar.current, delta * 60);
  });

  return null;
};
