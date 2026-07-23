import { createContext } from "react";
import * as THREE from "three";

// Context sharing the current planet's altitude and group ref with nested components.
export const PlanetContext = createContext<{
  altitude: number;
  groupRef?: React.RefObject<THREE.Group>;
}>({ altitude: 0 });
