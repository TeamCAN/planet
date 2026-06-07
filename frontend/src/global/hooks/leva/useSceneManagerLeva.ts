import { useControls } from "leva";
import { useEffect } from "react";
import { SCENES } from "@/scenes/SceneManager";
import { useSceneStore } from "@/scenes/stores/useSceneStore";

export const useSceneManagerLeva = () => {
  const currentScene = useSceneStore((state) => state.currentScene);

  const [, set] = useControls(() => ({
    scene: {
      options: Object.keys(SCENES),
      value: currentScene,
      onChange: (s: string) => {
        const store = useSceneStore.getState();
        if (store.currentScene !== s) {
          store.setCurrentScene(s);
        }
      },
    },
  }));

  useEffect(() => {
    set({ scene: currentScene });
  }, [currentScene, set]);
}