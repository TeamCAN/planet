import { Physics } from "@react-three/rapier";
import { LevaContext } from "./canvas/helpers/LevaProvider";
import { useContext } from "react";

export function PhysicsWrapper({ children }: { children: React.ReactNode }) {
  const leva = useContext(LevaContext);
  
  return (
    <Physics gravity={[0, 0, 0]} interpolate={true} debug={leva.collider}>
      {children}
    </Physics>
  );
}