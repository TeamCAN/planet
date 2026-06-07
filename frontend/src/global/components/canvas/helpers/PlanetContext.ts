import { createContext } from "react";
import * as THREE from "three";

export const PlanetContext = createContext<{
  altitude: number;
  groupRef?: React.RefObject<THREE.Group>;
}>({ altitude: 0 });
