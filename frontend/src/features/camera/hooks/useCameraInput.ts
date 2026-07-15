import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";

// Hook that captures mouse look input for the basic (gameplay) camera:
// locks the pointer on canvas click and accumulates mouse movement deltas into the store.
export const useCameraInput = () => {
  const { gl } = useThree();

  useEffect(() => {
    // Only track mouse movement while the pointer is locked to the canvas.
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
  }, [gl]);
};