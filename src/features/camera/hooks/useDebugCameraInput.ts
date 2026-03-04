import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { debugCameraSettings } from "@/features/camera/constants";

export const useDebugCameraInput = () => {
  const { gl } = useThree();

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === gl.domElement) {
        const { rotation } = useCameraStore.getState();

        const newYaw = rotation.yaw - e.movementX * debugCameraSettings.mouseSensitivity;
        
        const newPitch = Math.max(
          -Math.PI / 2, 
          Math.min(Math.PI / 2, rotation.pitch - e.movementY * debugCameraSettings.mouseSensitivity)
        );

        useCameraStore.setState({ 
          rotation: { yaw: newYaw, pitch: newPitch } 
        });
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      
      if (key === "w" || key === "a" || key === "s" || key === "d" || 
          key === "q" || key === "e" || key === "shift") {
        const { debugKeys } = useCameraStore.getState();
        
        if (key === "w") useCameraStore.setState({ debugKeys: { ...debugKeys, forward: true } });
        if (key === "s") useCameraStore.setState({ debugKeys: { ...debugKeys, backward: true } });
        if (key === "a") useCameraStore.setState({ debugKeys: { ...debugKeys, left: true } });
        if (key === "d") useCameraStore.setState({ debugKeys: { ...debugKeys, right: true } });
        if (key === "q") useCameraStore.setState({ debugKeys: { ...debugKeys, up: true } });
        if (key === "e") useCameraStore.setState({ debugKeys: { ...debugKeys, down: true } });
        if (key === "shift") useCameraStore.setState({ debugKeys: { ...debugKeys, shift: true } });
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      
      if (key === "w" || key === "a" || key === "s" || key === "d" || 
          key === "q" || key === "e" || key === "shift") {
        const { debugKeys } = useCameraStore.getState();
        
        if (key === "w") useCameraStore.setState({ debugKeys: { ...debugKeys, forward: false } });
        if (key === "s") useCameraStore.setState({ debugKeys: { ...debugKeys, backward: false } });
        if (key === "a") useCameraStore.setState({ debugKeys: { ...debugKeys, left: false } });
        if (key === "d") useCameraStore.setState({ debugKeys: { ...debugKeys, right: false } });
        if (key === "q") useCameraStore.setState({ debugKeys: { ...debugKeys, up: false } });
        if (key === "e") useCameraStore.setState({ debugKeys: { ...debugKeys, down: false } });
        if (key === "shift") useCameraStore.setState({ debugKeys: { ...debugKeys, shift: false } });
      }
    };

    const handleCanvasClick = () => {
      gl.domElement.requestPointerLock();
    };

    gl.domElement.addEventListener("click", handleCanvasClick);
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);

    return () => {
      gl.domElement.removeEventListener("click", handleCanvasClick);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [gl]);
};
