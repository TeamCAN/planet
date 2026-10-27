import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import {
  addCameraMouseDelta,
  clearCameraMouseDelta,
} from "@/features/camera/cameraInputBuffer";
import { requestCameraPointerLock } from "@/features/camera/requestCameraPointerLock";
import { registerCameraCanvas } from "@/features/camera/activeCameraCanvas";
import { canCaptureMovementInput } from '@/features/player/movementInput';

export const useCameraInput = (enabled = true) => {
  const { gl } = useThree();

  useEffect(() => {
    if (!enabled) return;
    const unregisterCanvas = registerCameraCanvas(gl.domElement);

    const handleMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === gl.domElement && canCaptureMovementInput()) {
        addCameraMouseDelta(e.movementX, e.movementY);
      }
    };

    // Request pointer lock when the user clicks the canvas.
    const handleCanvasClick = () => {
      void requestCameraPointerLock(gl.domElement);
    };

    const handlePointerLockChange = () => {
      if (document.pointerLockElement !== gl.domElement) {
        clearCameraMouseDelta();
      }
    };

    gl.domElement.addEventListener("click", handleCanvasClick);
    gl.domElement.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("pointerlockchange", handlePointerLockChange);

    return () => {
      unregisterCanvas();
      gl.domElement.removeEventListener("click", handleCanvasClick);
      gl.domElement.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("pointerlockchange", handlePointerLockChange);
    };
  }, [enabled, gl]);
};
