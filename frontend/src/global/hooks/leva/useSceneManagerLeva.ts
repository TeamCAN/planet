import { useControls } from "leva";
import { useEffect } from "react";
import { SCENES } from "@/scenes/SceneManager";
import { useSceneStore } from "@/scenes/stores/useSceneStore";

export const useSceneManagerLeva = () => {
  const currentScene = useSceneStore((state) => state.currentScene);
  const setCurrentScene = useSceneStore((state) => state.setCurrentScene);

  const [, set] = useControls(() => ({
    scene: {
      options: Object.keys(SCENES),
      value: currentScene,
      onChange: (s: string) => {
        if (currentScene !== s) {
          setCurrentScene(s);
        }
      },
    },
  }));

  useEffect(() => {
    set({ scene: currentScene });
  }, [currentScene, set]);
}