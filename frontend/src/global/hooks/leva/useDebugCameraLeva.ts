import { debugCameraSettings } from "@/features/camera/constants";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { useControls } from "leva";
import { useEffect } from 'react';
import { useDevelopmentMode } from '@/features/ui/hooks/useDevelopmentMode';

// 디버그 카메라 전환 및 설정 제어
export const useDebugCameraLeva = () => {
  const developmentMode = useDevelopmentMode();
  const { isActive, speed, showCulling, showCullingBounds } = useControls('Debug Camera', {
      isActive: false,
      speed: {
        value: debugCameraSettings.moveSpeed,
        min: 0,
        max: 100,
        step: 1,
      },
      showCulling: {
        value: true,
      },
      showCullingBounds: {
        value: false,
      }
    }, { collapsed: true });

  useEffect(() => {
    useCameraStore.getState().setDebugCameraSpeed(speed);
  }, [speed]);

  useEffect(() => {
    useCameraStore.getState().setIsDebugCamera(isActive && developmentMode);
  }, [isActive, developmentMode]);

  return { isDebugCameraActive: isActive && developmentMode, showCulling, showCullingBounds };
}
