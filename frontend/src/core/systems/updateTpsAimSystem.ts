import type { World } from "koota";
import * as THREE from "three";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";

const _aimForward = new THREE.Vector3();

export const updateTpsAimSystem = (world: World) => {
  if (useSceneStore.getState().currentScene !== "EMBER_PLANET") return;

  const camera = useCameraStore.getState().basicCameraRef;

  world.query(IsPlayer, CharacterRef).updateEach(([, character]) => {
    if (camera) {
      camera.getWorldDirection(_aimForward).normalize();
    } else {
      _aimForward.copy(character.planarForward).normalize();
    }

    if (_aimForward.lengthSq() < 0.000001) {
      _aimForward.copy(character.planarForward).normalize();
    }
    if (_aimForward.lengthSq() < 0.000001) {
      _aimForward.set(0, 0, -1).projectOnPlane(character.up).normalize();
    }

    character.aimForward.copy(_aimForward);
  });
};
