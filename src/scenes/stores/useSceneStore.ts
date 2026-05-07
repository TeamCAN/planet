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
      name: 'scene-storage', // 로컬 스토리지에 저장될 키 이름
      storage: createJSONStorage(() => localStorage), 
    }
  )
);