import { create } from 'zustand';

export type ShaderStatus = 'idle' | 'compiling' | 'complete';
export type GeometryStage = 'checking-cache' | 'loading-cache' | 'generating';
export type PlayerSpawnStatus = 'idle' | 'resolving' | 'ready' | 'failed';

interface LoadingState {
  isTransitionComplete: boolean; // 로딩창의 완전한 종료 여부
  isWorldRevealActive: boolean; // 로딩창 아래에서 월드 공개 애니메이션 시작 여부
  shaderStatus: ShaderStatus;
  geometryStage: GeometryStage;
  geometryProgress: number;
  sceneProgress: number;
  gpuPreparationCompleted: number;
  gpuPreparationTotal: number;
  gpuPreparationLabel: string;
  hasSceneWork: boolean;
  playerSpawnStatus: PlayerSpawnStatus;
  playerSpawnError: string | null;
  isPlayerPhysicsFrozen: boolean;
  setTransitionComplete: (complete: boolean) => void;
  setWorldRevealActive: (active: boolean) => void;
  beginLoadingSession: () => void;
  setShaderStatus: (status: ShaderStatus) => void;
  setGeometryStage: (stage: GeometryStage) => void;
  setGeometryProgress: (progress: number) => void;
  beginScenePreparation: () => void;
  setSceneProgress: (progress: number) => void;
  completeScenePreparation: () => void;
  beginGpuPreparation: (total: number) => void;
  setGpuPreparationCompleted: (completed: number, label?: string) => void;
  setPlayerPhysicsFrozen: (frozen: boolean) => void;
  beginPlayerSpawn: () => void;
  completePlayerSpawn: () => void;
  failPlayerSpawn: (message: string) => void;
}

export const useLoadingStore = create<LoadingState>((set) => ({
  isTransitionComplete: false,
  isWorldRevealActive: false,
  shaderStatus: 'idle',
  geometryStage: 'checking-cache',
  geometryProgress: 0,
  sceneProgress: 0,
  gpuPreparationCompleted: 0,
  gpuPreparationTotal: 0,
  gpuPreparationLabel: '',
  hasSceneWork: false,
  playerSpawnStatus: 'idle',
  playerSpawnError: null,
  isPlayerPhysicsFrozen: true,
  setTransitionComplete: (complete) => set({
    isTransitionComplete: complete,
    ...(!complete && { isPlayerPhysicsFrozen: true }),
  }),
  setWorldRevealActive: (isWorldRevealActive) => set({ isWorldRevealActive }),
  setShaderStatus: (status) => set({ shaderStatus: status }),
  setGeometryStage: (geometryStage) => set({ geometryStage }),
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
  beginLoadingSession: () => set((state) => ({
    isTransitionComplete: false,
    isWorldRevealActive: false,
    shaderStatus: 'idle',
    geometryStage: 'checking-cache',
    geometryProgress: 0,
    sceneProgress: 0,
    gpuPreparationCompleted: 0,
    gpuPreparationTotal: 0,
    gpuPreparationLabel: '',
    hasSceneWork: false,
    playerSpawnStatus: state.playerSpawnStatus === 'resolving' ? 'resolving' : 'idle',
    playerSpawnError: null,
    isPlayerPhysicsFrozen: true,
  })),
  beginGpuPreparation: (total) => set({
    gpuPreparationCompleted: 0,
    gpuPreparationTotal: total,
    gpuPreparationLabel: '',
  }),
  setGpuPreparationCompleted: (completed, gpuPreparationLabel = '') => set((state) => ({
    gpuPreparationCompleted: Math.max(
      state.gpuPreparationCompleted,
      Math.min(state.gpuPreparationTotal, completed),
    ),
    gpuPreparationLabel,
  })),
  setPlayerPhysicsFrozen: (frozen) => set({ isPlayerPhysicsFrozen: frozen }),
  beginPlayerSpawn: () => set({
    playerSpawnStatus: 'resolving',
    playerSpawnError: null,
    isPlayerPhysicsFrozen: true,
  }),
  completePlayerSpawn: () => set(state => state.playerSpawnStatus === 'failed' ? state : { playerSpawnStatus: 'ready', playerSpawnError: null }),
  failPlayerSpawn: (message) => set({ playerSpawnStatus: 'failed', playerSpawnError: message, isPlayerPhysicsFrozen: true }),
}));
