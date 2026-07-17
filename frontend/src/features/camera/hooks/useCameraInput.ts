import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";

export const useCameraInput = (enabled = true) => {
  const { gl } = useThree();

  useEffect(() => {
    if (!enabled) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === gl.domElement) {
        useCameraStore.getState().addMouseDelta(e.movementX, e.movementY);
      }
    };

    // Request pointer lock when the user clicks the canvas.
    const handleCanvasClick = () => {
      gl.domElement.requestPointerLock();
    };

    gl.domElement.addEventListener("click", handleCanvasClick);
    window.addEventListener("mousemove", handleMouseMove);

    return () => {
      gl.domElement.removeEventListener("click", handleCanvasClick);
      window.removeEventListener("mousemove", handleMouseMove);
    };
  }, [enabled, gl]);
};
