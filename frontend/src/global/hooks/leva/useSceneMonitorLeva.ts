import { useControls } from "leva";
import { useSceneMonitorStore } from "@/scenes/stores/useSceneMonitorStore";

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
