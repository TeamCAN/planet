import { createContext, useRef } from "react";
import { useWorld } from "koota/react";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { usePlanetFrameSnap } from "@/global/hooks/usePlanetFrameSnap";
import { usePlanetInitialSnap } from "@/global/hooks/usePlanetInitialSnap";
import { usePlanetEntity } from "@/global/hooks/usePlanetEntity";
import { usePlanetLightBounceShader } from "../hooks/usePlanetLightBounceShader";

const PlanetContext = createContext({ altitude: 0 });

export function PlanetObject({ position, altitude = 0, children }: { position?: [number, number, number], altitude?: number, children: any }) {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();
  const groupRef = useRef<THREE.Group>(null!);

  const entityRef = usePlanetEntity(groupRef, { world, position, altitude });
  const initialized = usePlanetInitialSnap(groupRef, world, rapierWorld);
  usePlanetFrameSnap(groupRef, position, altitude, world, rapierWorld);
  usePlanetLightBounceShader(groupRef, altitude);

  entityRef && initialized

  return (
    <group ref={groupRef}>
      <PlanetContext.Provider value={{ altitude }}>
        {children}
      </PlanetContext.Provider>
    </group>
  );
}
