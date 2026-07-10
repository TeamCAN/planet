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
  initialPosition,
  fov = 75,
  near = 0.1,
  far = 1000,
}: DebugCameraProps) => {
  const world = useWorld();
  const savedDebugPosition = useCameraStore.getState().debugCameraInitialPosition;
  const spawnPosition = initialPosition
    ? initialPosition
    : savedDebugPosition.lengthSq() > 0
      ? [savedDebugPosition.x, savedDebugPosition.y, savedDebugPosition.z] as [number, number, number]
      : [0, 0, 0] as [number, number, number];
  const cameraRef = useRef<THREE.PerspectiveCamera>(null!);
  const [initialX, initialY, initialZ] = spawnPosition;

  useLayoutEffect(() => {
    cameraRef.current.position.set(initialX, initialY, initialZ);
    cameraRef.current.updateMatrixWorld(true);
    useCameraStore.getState().setDebugCameraRef(cameraRef.current);
    return () => {
      useCameraStore.getState().setDebugCameraRef(null);
    };
  }, [initialX, initialY, initialZ]);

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
    cameraRef.current.position.set(initialX, initialY, initialZ);
    cameraRef.current.updateMatrixWorld(true);
  }, [initialX, initialY, initialZ]);

  useDebugCameraInput();

  return (
    <PerspectiveCamera
      ref={cameraRef}
      makeDefault 
      position={spawnPosition}
      fov={fov}
      near={near}
      far={far}
      name="DebugCamera"
    />
  );
}

export default function DebugCameraRenderer(props: DebugCameraProps){
  return <DebugCamera {...props} />;
};
