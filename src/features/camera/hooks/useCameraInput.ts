import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";

export const useCameraInput = (sensitivity: number = 0.002) => {
  const { gl } = useThree();

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === gl.domElement) {
        
        const { rotation } = useCameraStore.getState();

        const newYaw = rotation.yaw - e.movementX * sensitivity;
        
        const newPitch = Math.max(
          -Math.PI / 3, 
          Math.min(Math.PI / 3, rotation.pitch - e.movementY * sensitivity)
        );

        useCameraStore.setState({ 
          rotation: { yaw: newYaw, pitch: newPitch } 
        });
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