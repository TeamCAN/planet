import { debugCameraSettings } from "@/features/camera/constants";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { useControls } from "leva";
import { useEffect } from "react";

// Leva debug panel controls for toggling and configuring the debug camera
export const useDebugCameraLeva = () => {
  const { isActive, speed, showCulling  } = useControls('Debug Camera', {
      isActive: false,
      speed: {
        value: debugCameraSettings.moveSpeed,
        min: 0,
        max: 100,
        step: 1,
        render: (get) => get('Debug Camera.isActive')
      },
      showCulling: {
        value: true,
        render: (get) => get('Debug Camera.isActive')
      }
    });
  
  const setDebugCameraSpeed = useCameraStore((state) => state.setDebugCameraSpeed);

  const setIsDebugCamera = useCameraStore((state) => state.setIsDebugCamera);

  useEffect(() => {
    setDebugCameraSpeed(speed);
  }, [setDebugCameraSpeed, speed]);

  useEffect(() => {
    setIsDebugCamera(isActive);
  }, [isActive, setIsDebugCamera]);

  return { isDebugCameraActive: isActive, speed, showCulling };
}
