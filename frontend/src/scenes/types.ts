import type { SCENES } from "./SceneManager";

export interface SceneState {
  currentScene: string;
  lastGameScene: string;
  setCurrentScene: (scene: string) => void;
}

export type SceneType = keyof typeof SCENES;