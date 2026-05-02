import { create } from "zustand";
import { SCENES } from "@/scenes/SceneManager";

type SceneComponent = (typeof SCENES)[keyof typeof SCENES];

interface SceneState {
  currentScene: SceneComponent;
  setScene: (scene: SceneComponent) => void;
}

export const useSceneStore = create<SceneState>((set) => ({
  currentScene: SCENES.GAME,
  setScene: (scene) => set({ currentScene: scene }),
}));
