import { useEffect, useRef } from 'react';
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber';
import { useCameraStore } from '../stores/useCameraStore';

export const usePersistCameraPosition = (camRef: React.RefObject<THREE.PerspectiveCamera>) => {
  const lastPositionRef = useRef(new THREE.Vector3());

  useFrame(() => {
    if (camRef.current) {
      lastPositionRef.current.copy(camRef.current.position);
    }
  });

  useEffect(() => {
    if (camRef.current) {
      lastPositionRef.current.copy(camRef.current.position);
    }
    return () => {
      useCameraStore.getState().setDebugCameraInitialPosition(lastPositionRef.current.clone());
    }
  }, [])
}