import { useControls } from "leva";
import { SCENES } from "@/scenes/SceneManager";
import { useSceneStore } from "@/scenes/stores/useSceneStore";

// Leva debug panel dropdown for switching between registered scenes
export const useSceneManagerLeva = () => {
  const currentScene = useSceneStore((state) => state.currentScene);

  useControls(() => ({
    scene: {
      options: Object.keys(SCENES),
      value: currentScene,
      onChange: (s: string) => {
        // Only update the store when the selected scene actually changes
        const store = useSceneStore.getState();
        if (store.currentScene !== s) {
          store.setCurrentScene(s);
        }
      },
    },
  }));

  return { currentScene };
}
