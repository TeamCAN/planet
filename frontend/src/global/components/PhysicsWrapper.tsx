import { Physics } from "@react-three/rapier";
import { useEffect, useState } from "react";
import { useLevaRuntimeStore } from '@/global/stores/useLevaRuntimeStore';

// Wraps children in the Rapier Physics provider, pausing simulation when the tab is hidden and toggling debug rendering via Leva.
export function PhysicsWrapper({
  children,
  inactive = false,
}: {
  children: React.ReactNode;
  inactive?: boolean;
}) {
  const collider = useLevaRuntimeStore((state) => state.collider);

  const [paused, setPaused] = useState(typeof document !== "undefined" && document.visibilityState === "hidden");
  // Pause physics simulation whenever the document tab becomes hidden, resume when visible again.
  useEffect(() => {
    const handler = () => setPaused(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, []);

  return (
    <Physics gravity={[0, 0, 0]} timeStep="vary" paused={paused || inactive} debug={collider}>
      {children}
    </Physics>
  );
}
