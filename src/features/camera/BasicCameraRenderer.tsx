import { useEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei";
import { useWorld } from "koota/react";
import { IsCamera } from "@/core/traits/IsCamera";
import { ThreeRef } from "@/core/traits/ThreeRef";
import * as THREE from "three";
import { useCameraInput } from "@/features/camera/hooks/useCameraInput";

export interface CameraProps {
  initialPosition?: [number, number, number];
  fov?: number;
  near?: number;
  far?: number;
}

const BasicCamera = ({
  initialPosition = [0, 0, 10],
  fov = 75,
  near = 0.1,
  far = 1000,
}: CameraProps) => {
  const kootaWorld = useWorld();
  const cameraRef = useRef<THREE.PerspectiveCamera>(null!);

  const { set } = useThree();

  useEffect(() => {
    if (cameraRef.current) {
      set({ camera: cameraRef.current });

      const cameraEntity = kootaWorld.spawn(
        IsCamera(),
        ThreeRef(cameraRef.current)
      );

      return () => {
        cameraEntity.destroy();
      };
    }
  }, [kootaWorld, set]);

  useCameraInput();

  return (
    <PerspectiveCamera
      ref={cameraRef}
      makeDefault 
      position={initialPosition}
      fov={fov}
      near={near}
      far={far}
    />
  );
}

export default function BasicCameraRenderer(){
  return <BasicCamera />;
};