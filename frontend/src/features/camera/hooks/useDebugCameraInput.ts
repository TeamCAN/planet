import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { canCaptureMovementInput, listenToMovementInput } from '@/features/player/movementInput';
import {
  addCameraMouseDelta,
  clearDebugCameraKeys,
  clearCameraMouseDelta,
  setDebugCameraKeys,
} from "@/features/camera/cameraInputBuffer";
import { bindCameraPointerLock } from "@/features/camera/bindCameraPointerLock";
import { registerCameraCanvas } from "@/features/camera/activeCameraCanvas";

// 자유 이동 디버그 카메라의 마우스 및 키보드 입력 수집
export const useDebugCameraInput = (enabled = true) => {
  const { gl } = useThree();

  useEffect(() => {
    if (!enabled) {
      clearDebugCameraKeys();
      clearCameraMouseDelta();
      return;
    }

    const unregisterCanvas = registerCameraCanvas(gl.domElement);
    // 캔버스에 포인터가 잠긴 동안만 마우스 이동량 수집
    const handleMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === gl.domElement && canCaptureMovementInput()) {
        addCameraMouseDelta(e.movementX, e.movementY);
      }
    };

    const unsubscribe = listenToMovementInput(keys => {
      setDebugCameraKeys({
        forward: keys.forward,
        backward: keys.backward,
        left: keys.left,
        right: keys.right,
        up: keys.up,
        down: keys.down,
        shift: keys.boost,
      });
    });

    const unbindPointerLock = bindCameraPointerLock(gl.domElement);

    const handlePointerLockChange = () => {
      if (document.pointerLockElement !== gl.domElement) {
        clearCameraMouseDelta();
      }
    };

    gl.domElement.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("pointerlockchange", handlePointerLockChange);

    return () => {
      unregisterCanvas();
      unbindPointerLock();
      gl.domElement.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("pointerlockchange", handlePointerLockChange);
      unsubscribe();
      clearDebugCameraKeys();
    };
  }, [enabled, gl]);
};
