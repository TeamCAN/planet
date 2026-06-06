import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { SceneState } from '../types';

export const useSceneStore = create<SceneState>()(
  persist(
    (set) => ({
      currentScene: "ENTRY", // 기본값
      lastGameScene: "PLANET", // 마지막으로 접속했던 게임 씬 (ENTRY 제외)
      setCurrentScene: (scene) => set((state) => ({
        currentScene: scene,
        lastGameScene: scene !== "ENTRY" ? scene : state.lastGameScene,
      })),
    }),
    {
      name: 'scene-storage', // 로컬 스토리지에 저장될 키 이름
      storage: createJSONStorage(() => localStorage), 
    }
  )
);