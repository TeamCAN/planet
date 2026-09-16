import { useFrame } from "@react-three/fiber";
import { useWorld } from "koota/react";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";

// React hook that, every frame, recomputes the player's "up" vector as the
// normalized direction from the planet center to the player (i.e. the surface normal).
export default function useUpdatePlayerUpVector(active = true) {
  const world = useWorld();

  useFrame(() => {
    if (!active) return;
    world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
      const pos = ctrl.position;
      ctrl.currentUp.set(pos.x, pos.y, pos.z).normalize();
    });
  });
}
