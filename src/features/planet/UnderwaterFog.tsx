import { useFrame, useThree } from '@react-three/fiber';
import { useRef, useEffect } from 'react';
import * as THREE from 'three';

export const UnderwaterFog = ({ isUnderwater }: { isUnderwater: boolean }) => {
  const { scene } = useThree();
  const targetFar = useRef(1000); // 평소엔 아주 멀리

  useEffect(() => {
    scene.fog = new THREE.Fog('#057f8f', 1, 1000);
  }, [scene]);

  useFrame((_, delta) => {
    if (!scene.fog) return;
    const fog = scene.fog as THREE.Fog;

    // 수중 상태에 따른 목표 거리 설정
    targetFar.current = isUnderwater ? 20 : 1000; 

    // 부드럽게 안개 거리 조절 (Lerp)
    fog.far = THREE.MathUtils.lerp(fog.far, targetFar.current, delta * 40);
    // fog.far = targetFar.current; // 즉시 변경 (Lerp 제거)
  });

  return null;
};