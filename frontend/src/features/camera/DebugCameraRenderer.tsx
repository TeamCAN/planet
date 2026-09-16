import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PerspectiveCamera } from "@react-three/drei";
import { useWorld } from "koota/react";
import { ThreeRef } from "@/core/traits/ThreeRef";
import * as THREE from "three";
import { useDebugCameraInput } from "@/features/camera/hooks/useDebugCameraInput";
import { IsDebugCamera } from "@/core/traits/IsDebugCamera";
import { useCameraStore } from "./stores/useCameraStore";
import { planetSettings } from "@/features/planet/constants";
import { setDebugCameraForPrewarm } from '@/features/camera/debugCameraPrewarmRegistry';
import {
  VEGETATION_RENDER_LAYER,
  WATER_DEPTH_EXCLUDED_LAYER,
} from '@/features/planet/renderLayers';

export interface DebugCameraProps {
  active?: boolean;
  initialPosition?: [number, number, number];
  fov?: number;
  near?: number;
  far?: number;
}

// 자유 이동 디버그 카메라와 ECS 참조 관리
const DebugCamera = ({
  active = true,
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

  // 사전 준비용 카메라 참조 등록
  useLayoutEffect(() => {
    cameraRef.current.layers.enable(VEGETATION_RENDER_LAYER);
    cameraRef.current.layers.enable(WATER_DEPTH_EXCLUDED_LAYER);
    cameraRef.current.position.set(initialX, initialY, initialZ);
    cameraRef.current.updateMatrixWorld(true);
    setDebugCameraForPrewarm(cameraRef.current);
    return () => setDebugCameraForPrewarm(null);
  }, [initialX, initialY, initialZ]);

  useLayoutEffect(() => {
    if (!active) {
      useCameraStore.getState().setDebugCameraRef(null);
      return;
    }

    const basicCamera = useCameraStore.getState().basicCameraRef;
    if (basicCamera) {
      cameraRef.current.position.copy(basicCamera.position);
      cameraRef.current.quaternion.copy(basicCamera.quaternion);
      cameraRef.current.updateMatrixWorld(true);
    }
    useCameraStore.getState().setDebugCameraRef(cameraRef.current);

    return () => {
      useCameraStore.getState().setDebugCameraRef(null);
    };
  }, [active]);

  // 활성 상태에서만 카메라 ECS 엔티티 등록
  useEffect(() => {
    if (active && cameraRef.current) {
      const cameraEntity = world.spawn(
        IsDebugCamera(),
        ThreeRef(cameraRef.current)
      );


      return () => {
        cameraEntity.destroy();
      };
    }
  }, [active, world]);

  // 최초 마운트 위치 적용
  useEffect(() => {
    cameraRef.current.position.set(initialX, initialY, initialZ);
    cameraRef.current.updateMatrixWorld(true);
  }, [initialX, initialY, initialZ]);

  useDebugCameraInput(active);

  return (
    <PerspectiveCamera
      ref={cameraRef}
      makeDefault={active}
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
