import type { World } from "koota";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import * as THREE from "three";

// Reused scratch vector to avoid per-call allocations
const _pos = new THREE.Vector3();

// Finds the local player entity and returns its current world position
export default function getPlayerLocation(world: World) {
  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
    _pos.copy(ctrl.position);
  });

  return _pos;
}