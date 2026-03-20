import { create } from "zustand";

// SceneManager의 SCENES 키와 동일하게 유지
export type SceneName =
  | "GAME"
  | "PLANET"
  | "SNOW"
  | "UI_TEST"
  | "PEER_TEST"
  | "AUTH_TEST"
  | "INTEGRATED"
  | "NAMETAG_TEST";

interface SceneState {
  currentScene: SceneName;
  setCurrentScene: (scene: SceneName) => void;
}

export const useSceneStore = create<SceneState>((set) => ({
  currentScene: "PLANET",
  setCurrentScene: (scene) => set({ currentScene: scene }),
}));
