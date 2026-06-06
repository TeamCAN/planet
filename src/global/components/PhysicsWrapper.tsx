import { Physics } from "@react-three/rapier";
import { LevaContext } from "./canvas/helpers/LevaContext";
import { useContext, useEffect, useState } from "react";

export function PhysicsWrapper({ children }: { children: React.ReactNode }) {
  const leva = useContext(LevaContext);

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