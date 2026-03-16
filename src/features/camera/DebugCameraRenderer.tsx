import { useEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei";
import { useWorld } from "koota/react";
import { ThreeRef } from "@/core/traits/ThreeRef";
import * as THREE from "three";
import { useDebugCameraInput } from "@/features/camera/hooks/useDebugCameraInput";
import { IsDebugCamera } from "@/core/traits/IsDebugCamera";
import getPlayerLocation from "@/core/systems/getPlayerLocation";

export interface DebugCameraProps {
  initialPosition?: [number, number, number];
  fov?: number;
  near?: number;
  far?: number;
}

const DebugCamera = ({
  initialPosition = [0, 505, 10],
  fov = 75,
  near = 0.1,
  far = 1000,
}: DebugCameraProps) => {
  const world = useWorld();
  const cameraRef = useRef<THREE.PerspectiveCamera>(null!);

  const { set } = useThree();

  useEffect(() => {
    if (cameraRef.current) {
      set({ camera: cameraRef.current });

      const cameraEntity = world.spawn(
        IsDebugCamera(),
        ThreeRef(cameraRef.current)
      );

      return () => {
        cameraEntity.destroy();
      };
    }
  }, [world, set]);

  useEffect(() => {
    const playerLocation = getPlayerLocation(world);
    if (playerLocation.lengthSq() > 0) {
      cameraRef.current.position.set(playerLocation.x, playerLocation.y, playerLocation.z);
    } else {
      cameraRef.current.position.set(initialPosition[0], initialPosition[1], initialPosition[2]);
    }
    
    // 강제로 matrix 업데이트를 트리거
    cameraRef.current.updateMatrixWorld(true);
  }, []);

  useDebugCameraInput();

  return (
    <PerspectiveCamera
      ref={cameraRef}
      makeDefault 
      fov={fov}
      near={near}
      far={far}
    />
  );
}

export default function DebugCameraRenderer(){
  return <DebugCamera />;
};
