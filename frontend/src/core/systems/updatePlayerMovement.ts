import type { World } from "koota";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { useSceneStore } from "@/scenes/stores/useSceneStore";
import { updateDefaultPlayerMovement } from "@/core/systems/updateDefaultPlayerMovement";
import { updateSnowPlayerMovement } from "@/core/systems/updateSnowPlayerMovement";

export const updatePlayerMovement = (world: World, delta: number) => {
  const { isDebugCamera } = useCameraStore.getState();
  if (isDebugCamera) return;

  const { currentScene } = useSceneStore.getState();

  if (currentScene === "SNOW" || currentScene === "PLANET") {
    updateSnowPlayerMovement(world, delta);
  } else {
    updateDefaultPlayerMovement(world, delta);
  }
};