import { Physics } from "@react-three/rapier";
import { LevaContext } from "./canvas/helpers/LevaContext";
import { useContext, useEffect, useState } from "react";

// Wraps children in the Rapier Physics provider, pausing simulation when the tab is hidden and toggling debug rendering via Leva.
export function PhysicsWrapper({ children }: { children: React.ReactNode }) {
  const leva = useContext(LevaContext);

  const [paused, setPaused] = useState(typeof document !== "undefined" && document.visibilityState === "hidden");
  // Pause physics simulation whenever the document tab becomes hidden, resume when visible again.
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