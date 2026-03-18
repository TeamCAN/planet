import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";

export const useCameraInput = () => {
  const { gl } = useThree();

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === gl.domElement) {
        useCameraStore.getState().addMouseDelta(e.movementX, e.movementY);
      }
    };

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