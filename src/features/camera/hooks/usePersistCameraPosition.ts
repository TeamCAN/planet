import { useEffect } from 'react';
import * as THREE from 'three'
import { useCameraStore } from '../stores/useCameraStore';

export const usePersistCameraPosition = (camRef: React.RefObject<THREE.PerspectiveCamera>) => {
  
  useEffect(() => {
    const currentCamera = camRef.current;
    const cameraStore = useCameraStore.getState();
    return () => {
      if(currentCamera){
        cameraStore.setDebugCameraInitialPosition(currentCamera.position);
      }
    }
  }, [])
}