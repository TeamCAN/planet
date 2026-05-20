import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { SceneState } from '../types';

export const useSceneStore = create<SceneState>()(
  persist(
    (set) => ({
      currentScene: "ENTRY", // 기본값
      setCurrentScene: (scene) => set({ currentScene: scene }),
    }),
    {
      name: 'scene-storage',
      storage: createJSONStorage(() => localStorage),
      // 앱 시작 시 항상 ENTRY로 리셋 — 씬 크래시 후 재시작해도 무한 루프 방지
      onRehydrateStorage: () => (state) => {
        if (state) state.currentScene = "ENTRY";
      },
    }
  )
);