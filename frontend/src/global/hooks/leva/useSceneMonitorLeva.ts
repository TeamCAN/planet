import { useControls } from "leva";
import { useSceneMonitorStore } from "@/scenes/stores/useSceneMonitorStore";

// 장면 모니터 오버레이 활성화 제어
export const useSceneMonitorLeva = () => {
  const isActive = useSceneMonitorStore((state) => state.isActive);
  const setIsActive = useSceneMonitorStore((state) => state.setIsActive);

  useControls('Scene Monitor', {
    isActive: {
      value: isActive,
      onChange: setIsActive,
    },
  }, { collapsed: true });

  return { isSceneMonitorActive: isActive };
}
