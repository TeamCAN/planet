import { createContext, useMemo, useRef, type ReactNode } from "react";
import { useWorld } from "koota/react";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { usePlanetFrameSnap } from "@/global/hooks/usePlanetFrameSnap";
import { usePlanetInitialSnap } from "@/global/hooks/usePlanetInitialSnap";
import { usePlanetEntity } from "@/global/hooks/usePlanetEntity";
import { usePlanetLightBounceShader } from "@/global/hooks/usePlanetLightBounceShader";

export const PlanetContext = createContext<{ altitude: number; groupRef?: React.RefObject<THREE.Group> }>({ altitude: 0 });

export interface PlanetProps {
  position?: [number, number, number],
  altitude?: number,
  physics?: boolean,
}

const DEFAULT_POSITION: [number, number, number] = [0, 0, 0];
const WORLD_UP = new THREE.Vector3(0, 1, 0);

function PhysicsPlanetObject({ position, altitude = 0, children }: { children: ReactNode } & PlanetProps) {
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
      <PlanetContext.Provider value={{ altitude, groupRef }}>
        {children}
      </PlanetContext.Provider>
    </group>
  );
}

function PreviewPlanetObject({ position, altitude = 0, children }: { children: ReactNode } & PlanetProps) {
  const groupRef = useRef<THREE.Group>(null!);
  const transform = useMemo(() => {
    const source = new THREE.Vector3(...(position ?? DEFAULT_POSITION));
    const up = source.lengthSq() > 0 ? source.clone().normalize() : WORLD_UP.clone();
    const snapped = source.clone().addScaledVector(up, altitude);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(WORLD_UP, up);

    return { position: snapped, quaternion };
  }, [position, altitude]);

  usePlanetLightBounceShader(groupRef, altitude);

  return (
    <group ref={groupRef} position={transform.position} quaternion={transform.quaternion}>
      <PlanetContext.Provider value={{ altitude, groupRef }}>
        {children}
      </PlanetContext.Provider>
    </group>
  );
}

export function PlanetObject({ physics = true, ...props }: { children: ReactNode } & PlanetProps) {
  if (!physics) {
    return <PreviewPlanetObject {...props} />;
  }

  return <PhysicsPlanetObject {...props} />;
}
