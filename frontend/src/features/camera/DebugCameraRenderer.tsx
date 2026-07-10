import { useEffect, useLayoutEffect, useRef } from "react";
import { PerspectiveCamera } from "@react-three/drei";
import { useWorld } from "koota/react";
import { ThreeRef } from "@/core/traits/ThreeRef";
import * as THREE from "three";
import { useDebugCameraInput } from "@/features/camera/hooks/useDebugCameraInput";
import { IsDebugCamera } from "@/core/traits/IsDebugCamera";
import { useCameraStore } from "./stores/useCameraStore";

export interface DebugCameraProps {
  initialPosition?: [number, number, number];
  fov?: number;
  near?: number;
  far?: number;
}

const DebugCamera = ({
  initialPosition = [0, 0, 0],
  fov = 75,
  near = 0.1,
  far = 1000,
}: DebugCameraProps) => {
  const world = useWorld();
  const cameraRef = useRef<THREE.PerspectiveCamera>(null!);
  const [initialX, initialY, initialZ] = initialPosition;

  useLayoutEffect(() => {
    useCameraStore.getState().setDebugCameraRef(cameraRef.current);
    return () => {
      useCameraStore.getState().setDebugCameraRef(null);
    };
  }, []);

  useEffect(() => {
    if (cameraRef.current) {
      const cameraEntity = world.spawn(
        IsDebugCamera(),
        ThreeRef(cameraRef.current)
      );


      return () => {
        cameraEntity.destroy();
      };
    }
  }, [world]);

  useEffect(() => {
    const initPos = useCameraStore.getState().debugCameraInitialPosition;
    if (initPos.lengthSq() > 0) {
      cameraRef.current.position.set(
        initPos.x,
        initPos.y,
        initPos.z
      );
    } else {
      cameraRef.current.position.set(initialX, initialY, initialZ);
    }

    // 강제로 matrix 업데이트를 트리거
    cameraRef.current.updateMatrixWorld(true);
  }, [initialX, initialY, initialZ]);

  useDebugCameraInput();

  return (
    <PerspectiveCamera
      ref={cameraRef}
      makeDefault 
      fov={fov}
      near={near}
      far={far}
      name="DebugCamera"
    />
  );
}

export default function DebugCameraRenderer(){
  return <DebugCamera />;
};
