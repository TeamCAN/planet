import { useFrame } from "@react-three/fiber";
import { useWorld } from "koota/react";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";

export default function updatePlayerUpVector() {
  const kootaWorld = useWorld();

  useFrame(() => {
    kootaWorld.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
      const pos = ctrl.position;
      ctrl.currentUp.set(pos.x, pos.y, pos.z).normalize();
    });
  });
}