import { Physics } from "@react-three/rapier";
import { LevaContext } from "./canvas/helpers/LevaContext";
import { useContext, useEffect, useState } from "react";

export function PhysicsWrapper({ children }: { children: React.ReactNode }) {
  const leva = useContext(LevaContext);

  // 탭 unfocus 시 rAF가 throttle/정지되고, refocus 첫 frame의 delta가 unfocus 동안의
  // 누적 시간(수 초)으로 폭증 → updatePlayerMovement가 그 큰 delta로 velocity/displacement
  // 누적해 플레이어가 이상한 위치로 날아감. visibilitychange로 physics 일시정지하고
  // refocus 시 delta가 정상화된 다음에 재개.
  const [paused, setPaused] = useState(typeof document !== "undefined" && document.visibilityState === "hidden");
  useEffect(() => {
    const handler = () => setPaused(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, []);

  return (
    <Physics gravity={[0, 0, 0]} timeStep="vary" paused={paused} debug={leva.collider}>
      {children}
    </Physics>
  );
}