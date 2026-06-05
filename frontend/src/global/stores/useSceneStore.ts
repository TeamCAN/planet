import { create } from "zustand";
import type { SceneType } from "@/scenes/types";

interface SceneState {
  currentScene: SceneType;
  setScene: (scene: SceneType) => void;
}

export const useSceneStore = create<SceneState>((set) => ({
  currentScene: "GAME",
  setScene: (scene) => set({ currentScene: scene }),
}));
