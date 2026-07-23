import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { useKeyboardControls } from "@/global/constants";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";

// Hook that captures both mouse look and WASD-style keyboard movement input
// for the free-fly debug camera, writing state into the camera store each frame.
export const useDebugCameraInput = () => {
  const { gl } = useThree();
  const [sub, getKeys] = useKeyboardControls();

  useEffect(() => {
    // Only track mouse movement while the pointer is locked to the canvas.
    const handleMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === gl.domElement) {
        useCameraStore.getState().addMouseDelta(e.movementX, e.movementY);
      }
    };

    // Mirror the current keyboard control state into the camera store's debugKeys.
    const updateKeys = () => {
      const keys = getKeys();
      useCameraStore.setState({
        debugKeys: {
          forward: keys.forward,
          backward: keys.backward,
          left: keys.left,
          right: keys.right,
          up: keys.up,
          down: keys.down,
          shift: keys.shift,
        }
      });
    };

    const unsubscribe = sub(updateKeys);

    // Request pointer lock when the user clicks the canvas.
    const handleCanvasClick = () => {
      gl.domElement.requestPointerLock();
    };

    gl.domElement.addEventListener("click", handleCanvasClick);
    window.addEventListener("mousemove", handleMouseMove);

    return () => {
      gl.domElement.removeEventListener("click", handleCanvasClick);
      window.removeEventListener("mousemove", handleMouseMove);
      unsubscribe();
    };
  }, [gl, sub, getKeys]);
};
