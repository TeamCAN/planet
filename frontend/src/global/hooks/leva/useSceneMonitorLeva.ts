import { useControls } from "leva";
import { useSceneMonitorStore } from "@/scenes/stores/useSceneMonitorStore";

// Leva debug panel toggle for enabling/disabling the scene monitor overlay
export const useSceneMonitorLeva = () => {
  const { isActive, setIsActive } = useSceneMonitorStore();

  useControls('Scene Monitor', {
    isActive: {
      value: isActive,
      onChange: (v: boolean) => {
        setIsActive(v);
      },
    },
  });

  return { isSceneMonitorActive: isActive };
}
