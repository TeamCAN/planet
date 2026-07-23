import { useMemo, useRef, type ReactNode } from "react";
import { useWorld } from "koota/react";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { usePlanetFrameSnap } from "@/global/hooks/usePlanetFrameSnap";
import { usePlanetInitialSnap } from "@/global/hooks/usePlanetInitialSnap";
import { usePlanetEntity } from "@/global/hooks/usePlanetEntity";
import { usePlanetLightBounceShader } from "@/features/graphic/hooks/usePlanetLightBounceShader";
import { PlanetContext } from "./PlanetContext";

export interface PlanetProps {
  position?: [number, number, number],
  altitude?: number,
  physics?: boolean,
}

const DEFAULT_POSITION: [number, number, number] = [0, 0, 0];
const WORLD_UP = new THREE.Vector3(0, 1, 0);

// Renders a planet with physics-driven snapping/rotation and light bounce shader, providing PlanetContext to children.
function PhysicsPlanetObject({ position, altitude = 0, children }: { children: ReactNode } & PlanetProps) {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();
  const groupRef = useRef<THREE.Group>(null!);

  usePlanetEntity(groupRef, { world, position, altitude });
  usePlanetInitialSnap(groupRef, world, rapierWorld);
  usePlanetFrameSnap(groupRef, position, altitude, world);
  usePlanetLightBounceShader(groupRef, altitude);

  return (
    <group ref={groupRef}>
      <PlanetContext.Provider value={{ altitude, groupRef }}>
        {children}
      </PlanetContext.Provider>
    </group>
  );
}

// Renders a non-physics (preview) planet, computing its snapped position/orientation directly from the input position.
function PreviewPlanetObject({ position, altitude = 0, children }: { children: ReactNode } & PlanetProps) {
  const world = useWorld();
  const groupRef = useRef<THREE.Group>(null!);
  // Compute the surface-snapped position and orientation aligned to the "up" direction from origin.
  const transform = useMemo(() => {
    const source = new THREE.Vector3(...(position ?? DEFAULT_POSITION));
    const up = source.lengthSq() > 0 ? source.clone().normalize() : WORLD_UP.clone();
    const snapped = source.clone().addScaledVector(up, altitude);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(WORLD_UP, up);

    return { position: snapped, quaternion };
  }, [position, altitude]);

  usePlanetFrameSnap(groupRef, position, altitude, world);
  usePlanetLightBounceShader(groupRef, altitude);

  return (
    <group ref={groupRef} position={transform.position} quaternion={transform.quaternion}>
      <PlanetContext.Provider value={{ altitude, groupRef }}>
        {children}
      </PlanetContext.Provider>
    </group>
  );
}

// Public entry point that picks between the physics-enabled or preview planet implementation.
export function PlanetObject({ physics = true, ...props }: { children: ReactNode } & PlanetProps) {
  if (!physics) {
    return <PreviewPlanetObject {...props} />;
  }

  return <PhysicsPlanetObject {...props} />;
}
