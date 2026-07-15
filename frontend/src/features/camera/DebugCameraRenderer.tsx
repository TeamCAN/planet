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

// Free-fly debug camera component: registers itself as an ECS entity and
// restores its last known position so switching to/from the debug camera is seamless.
const DebugCamera = ({
  initialPosition = [0, 0, 0],
  fov = 75,
  near = 0.1,
  far = 1000,
}: DebugCameraProps) => {
  const world = useWorld();
  const cameraRef = useRef<THREE.PerspectiveCamera>(null!);

  // On unmount, save the camera ref into the store so other systems can access it.
  useLayoutEffect(() => {
    return () => {
      if(cameraRef.current) {
        useCameraStore.getState().setDebugCameraRef(cameraRef.current);
      }
    };
  }, []);

  // Spawn an ECS entity representing this camera so other systems can reference it,
  // and clean it up when the component unmounts.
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

  // On mount, restore the previously saved debug camera position if one exists,
  // otherwise fall back to the provided initial position.
  useEffect(() => {
    const initPos = useCameraStore.getState().debugCameraInitialPosition;
    if (initPos.lengthSq() > 0) {
      cameraRef.current.position.set(
        initPos.x,
        initPos.y,
        initPos.z
      );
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
      name="DebugCamera"
    />
  );
}

// Public entry point wrapping the debug camera component.
export default function DebugCameraRenderer(){
  return <DebugCamera />;
};
