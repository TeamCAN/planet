import { useEffect, useLayoutEffect, useRef } from "react";
import { PerspectiveCamera } from "@react-three/drei";
import { useWorld } from "koota/react";
import { IsCamera } from "@/core/traits/IsCamera";
import { ThreeRef } from "@/core/traits/ThreeRef";
import * as THREE from "three";
import { useCameraInput } from "@/features/camera/hooks/useCameraInput";
import { usePersistCameraPosition } from "./hooks/usePersistCameraPosition";
import { useCameraStore } from "./stores/useCameraStore";
import {
  VEGETATION_RENDER_LAYER,
  WATER_DEPTH_EXCLUDED_LAYER,
  WATER_RENDER_LAYER,
} from '@/features/planet/renderLayers';

export interface CameraProps {
  initialPosition?: [number, number, number];
  fov?: number;
  near?: number;
  far?: number;
  makeDefault?: boolean;
  inputEnabled?: boolean;
  initialLookAt?: [number, number, number];
  initialUp?: [number, number, number];
}

// 메인 게임 카메라를 ECS 엔티티로 등록
const BasicCamera = ({
  initialPosition = [0, 0, 10],
  fov = 75,
  near = 0.1,
  far = 1000,
  makeDefault = true,
  inputEnabled = true,
  initialLookAt,
  initialUp,
}: CameraProps) => {
  const kootaWorld = useWorld();
  const cameraRef = useRef<THREE.PerspectiveCamera>(null!);

  // On unmount, save the camera ref into the store so other systems can access it.
  useLayoutEffect(() => {
    if (initialUp) cameraRef.current.up.fromArray(initialUp).normalize();
    if (initialLookAt) cameraRef.current.lookAt(...initialLookAt);
    cameraRef.current.layers.enable(VEGETATION_RENDER_LAYER);
    cameraRef.current.layers.enable(WATER_DEPTH_EXCLUDED_LAYER);
    cameraRef.current.layers.enable(WATER_RENDER_LAYER);
    useCameraStore.getState().setBasicCameraRef(cameraRef.current);
    return () => {
      useCameraStore.getState().setBasicCameraRef(null);
    };
  }, [initialLookAt, initialUp]);

  // Spawn an ECS entity representing this camera so other systems can reference it,
  // and clean it up when the component unmounts.
  useEffect(() => {
    if (cameraRef.current) {
      const cameraEntity = kootaWorld.spawn(
        IsCamera(),
        ThreeRef(cameraRef.current)
      );


      return () => {
        cameraEntity.destroy();
      };
    }
  }, [kootaWorld]);

  usePersistCameraPosition(cameraRef);
  useCameraInput(inputEnabled);

  return (
    <>
      <PerspectiveCamera
        ref={cameraRef}
        makeDefault={makeDefault}
        position={initialPosition}
        fov={fov}
        near={near}
        far={far}
        name="BasicCamera"
        />
    </>
  );
}

export default function BasicCameraRenderer(props: CameraProps){
  return <BasicCamera {...props} />;
};
