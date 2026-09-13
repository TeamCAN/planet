import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { SceneState } from '../types';

const NON_GAME_SCENES = new Set(["ENTRY", "PLANET_SELECT", "SESSION_SELECT"]);
const DEFAULT_SCENE = import.meta.env?.DEV ? "PLANET" : "ENTRY";

export const useSceneStore = create<SceneState>()(
  persist(
    (set) => ({
      currentScene: DEFAULT_SCENE,
      lastGameScene: "PLANET",
      setCurrentScene: (scene) => set((state) => ({
        currentScene: scene,
        lastGameScene: NON_GAME_SCENES.has(scene) ? state.lastGameScene : scene,
      })),
    }),
    {
      name: 'scene-storage',
      storage: createJSONStorage(() => localStorage),
      merge: (persistedState, currentState) => {
        const merged = {
          ...currentState,
          ...(persistedState as Partial<SceneState>),
        };

        // In dev mode, skip restoring a persisted non-game scene (entry/select) so hot reloads land straight in-game.
        if (import.meta.env?.DEV && NON_GAME_SCENES.has(merged.currentScene)) {
          merged.currentScene = DEFAULT_SCENE;
        }

        return merged as SceneState;
      },
    }
  )
);
