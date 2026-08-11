import { create } from 'zustand';

export type ShaderStatus = 'idle' | 'compiling' | 'complete';

interface LoadingState {
  isTransitionComplete: boolean; // 로딩창의 완전한 종료 여부
  shaderStatus: ShaderStatus;
  geometryProgress: number;
  sceneProgress: number;
  hasSceneWork: boolean;
  isPlayerPhysicsFrozen: boolean;
  setTransitionComplete: (complete: boolean) => void;
  setShaderStatus: (status: ShaderStatus) => void;
  setGeometryProgress: (progress: number) => void;
  beginScenePreparation: () => void;
  setSceneProgress: (progress: number) => void;
  completeScenePreparation: () => void;
  setPlayerPhysicsFrozen: (frozen: boolean) => void;
}

export const useLoadingStore = create<LoadingState>((set) => ({
  isTransitionComplete: false,
  shaderStatus: 'idle',
  geometryProgress: 0,
  sceneProgress: 0,
  hasSceneWork: false,
  isPlayerPhysicsFrozen: true,
  setTransitionComplete: (complete) => set({
    isTransitionComplete: complete,
    ...(!complete && { isPlayerPhysicsFrozen: true }),
  }),
  setShaderStatus: (status) => set({ shaderStatus: status }),
  setGeometryProgress: (progress) => set((state) => ({
    geometryProgress: Math.max(state.geometryProgress, Math.min(100, progress)),
  })),
  beginScenePreparation: () => set({
    hasSceneWork: true,
    sceneProgress: 0,
  }),
  setSceneProgress: (progress) => set((state) => ({
    sceneProgress: Math.max(state.sceneProgress, Math.min(100, progress)),
  })),
  completeScenePreparation: () => set({
    sceneProgress: 100,
  }),
  setPlayerPhysicsFrozen: (frozen) => set({ isPlayerPhysicsFrozen: frozen }),
}));
