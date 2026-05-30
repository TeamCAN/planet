import type { World } from "koota";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import * as THREE from "three";

const _pos = new THREE.Vector3();

export default function getPlayerLocation(world: World) {
  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
    _pos.copy(ctrl.position);
  });

  return _pos;
}