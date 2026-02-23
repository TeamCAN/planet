import { useEffect, useRef } from "react";
import { useWorld } from "koota/react";
import { RigidBody, useRapier } from "@react-three/rapier";
import { ThreeRef } from "@/core/traits/ThreeRef";
import { PlanetTransform } from "@/core/traits/PlanetTransform";
import * as THREE from "three";
import { updatePlanetSnapSystem } from "@/core/systems/updatePlanetSnapSystem";

export function PlanetObject({ position, altitude = 0, children}: { position?: [number, number, number], altitude?: number, children: any }) {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();
  const ref = useRef<THREE.Group>(null!);
  const entity = useRef<any>(null);
  const rigidBodyRef = useRef<any>(null);
  
  useEffect(() => {
    const target = ref.current.children[0];
    if (!target || !world) return;
    
    target.position.copy(new THREE.Vector3(...position || [0, 0, 0]));

    entity.current = world.spawn(
      ThreeRef(target),
      PlanetTransform({ altitude })
    );

    return () => { if (entity.current) world.remove(entity.current); updatePlanetSnapSystem(world, rapierWorld);};
  }, [world, children]);

  const modifiedChildren = children.type && children.type.name === 'RigidBody' 
  ? { ...children, ref: rigidBodyRef }
  : children;

return (
  <group ref={ref}>
    <RigidBody ref={rigidBodyRef} type="fixed" position={position}>
      {modifiedChildren}
    </RigidBody>
  </group>
);
}