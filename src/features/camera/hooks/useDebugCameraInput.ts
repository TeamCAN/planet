import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { useKeyboardControls } from "@/global/constants";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";

export const useDebugCameraInput = () => {
  const { gl } = useThree();
  const [sub, getKeys] = useKeyboardControls();

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === gl.domElement) {
        useCameraStore.getState().addMouseDelta(e.movementX, e.movementY);
      }
    };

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
