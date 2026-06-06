import { useControls } from "leva";
import { SCENES } from "@/scenes/SceneManager";
import { useSceneStore } from "@/scenes/stores/useSceneStore";

export const useSceneManagerLeva = () => {
  const { currentScene, setCurrentScene } = useSceneStore();

  useControls({
    scene: {
      options: Object.keys(SCENES),
      value: currentScene,
      onChange: (s: string) => {
        setCurrentScene(s);
      },
    },
  });

  return { currentScene };
}
