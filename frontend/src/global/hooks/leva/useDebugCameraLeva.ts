import { debugCameraSettings } from "@/features/camera/constants";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { useControls } from "leva";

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
  
  // Sync the Leva-controlled speed/active state into the camera store
  const setDebugCamearaSpeed = useCameraStore((state) => state.setDebugCameraSpeed);
  setDebugCamearaSpeed(speed);

  const setIsDebugCamera = useCameraStore((state) => state.setIsDebugCamera);
  setIsDebugCamera(isActive);

  return { isDebugCameraActive: isActive, speed, showCulling };
}