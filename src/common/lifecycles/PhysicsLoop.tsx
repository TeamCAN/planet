import useRapier from "@/common/hooks/physics/useRapier";
import { useWorld } from "koota/react"
import usePhysicsTicker from "@/common/hooks/physics/usePhysicsTicker";
import { applyGlobalGravity } from "@/common/systems/physics/applyGlobalGravity";
import { syncTransformSystem } from "@/common/systems/syncTransformSystem";

export default function PhysicsLoop() {
  const world = useWorld();
  const rapier = useRapier();
  const {} = rapier;

  usePhysicsTicker((_rapierWorld) => {
    applyGlobalGravity(world);
    syncTransformSystem(world);
  });

  return <></>
}