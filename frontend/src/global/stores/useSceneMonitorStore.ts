import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

interface SceneMonitorState {
  isActive: boolean;
  setIsActive: (isActive: boolean) => void;
}

// Zustand store tracking whether the scene monitor is active, persisted to localStorage.
export const useSceneMonitorStore = create<SceneMonitorState>()(
  persist(
    (set) => ({
      isActive: false,
      setIsActive: (isActive) => set({ isActive }),
    }),
    {
      name: 'scene-monitor-storage',
      storage: createJSONStorage(() => localStorage),
    }
  )
);
