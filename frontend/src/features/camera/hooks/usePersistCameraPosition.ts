import { useEffect, useRef } from 'react';
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber';
import { useCameraStore } from '../stores/useCameraStore';

// Hook that continuously tracks a camera's position each frame and, on unmount,
// saves the last known position into the store so the debug camera can spawn there.
export const usePersistCameraPosition = (camRef: React.RefObject<THREE.PerspectiveCamera>) => {
  const lastPositionRef = useRef(new THREE.Vector3());

  // Keep a copy of the latest camera position every frame.
  useFrame(() => {
    if (camRef.current) {
      lastPositionRef.current.copy(camRef.current.position);
    }
  });

  useEffect(() => {
    const lastPosition = lastPositionRef.current;
    if (camRef.current) {
      lastPosition.copy(camRef.current.position);
    }
    // On unmount, persist the last position so it can be reused as the
    // debug camera's initial position.
    return () => {
      useCameraStore.getState().setDebugCameraInitialPosition(lastPosition.clone());
    }
  }, [camRef])
}
