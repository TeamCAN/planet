import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PerspectiveCamera } from "@react-three/drei";
import { useWorld } from "koota/react";
import { ThreeRef } from "@/core/traits/ThreeRef";
import * as THREE from "three";
import { useDebugCameraInput } from "@/features/camera/hooks/useDebugCameraInput";
import { IsDebugCamera } from "@/core/traits/IsDebugCamera";
import { useCameraStore } from "./stores/useCameraStore";
import { planetSettings } from "@/features/planet/constants";

export interface DebugCameraProps {
  initialPosition?: [number, number, number];
  fov?: number;
  near?: number;
  far?: number;
}

// Free-fly debug camera component: registers itself as an ECS entity and
// restores its last known position so switching to/from the debug camera is seamless.
const DebugCamera = ({
  initialPosition,
  fov = 75,
  near = 0.1,
  far = 1000,
}: DebugCameraProps) => {
  const world = useWorld();
  const [spawnPosition] = useState<[number, number, number]>(() => {
    if (initialPosition) return initialPosition;

    const cameraState = useCameraStore.getState();
    const basicPosition = cameraState.basicCameraRef?.position;
    if (basicPosition) return basicPosition.toArray();

    const savedPosition = cameraState.debugCameraInitialPosition;
    if (savedPosition.lengthSq() > 0) return savedPosition.toArray();

    return [0, planetSettings.radius + planetSettings.seaLevel + 10, 0];
  });
  const cameraRef = useRef<THREE.PerspectiveCamera>(null!);
  const [initialX, initialY, initialZ] = spawnPosition;

  // On unmount, save the camera ref into the store so other systems can access it.
  useLayoutEffect(() => {
    cameraRef.current.position.set(initialX, initialY, initialZ);
    cameraRef.current.updateMatrixWorld(true);
    useCameraStore.getState().setDebugCameraRef(cameraRef.current);
    return () => {
      useCameraStore.getState().setDebugCameraRef(null);
    };
  }, [initialX, initialY, initialZ]);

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
