import { create } from "zustand";
import type { SceneKey } from "@/scenes/SceneManager";

interface SceneState {
  currentScene: SceneKey;
  setScene: (scene: SceneKey) => void;
}

export const useSceneStore = create<SceneState>((set) => ({
  currentScene: "GAME",
  setScene: (scene) => set({ currentScene: scene }),
}));
