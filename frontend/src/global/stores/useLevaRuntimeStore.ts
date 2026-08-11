import { create } from 'zustand';

interface LevaRuntimeState {
  debugCamera: boolean;
  collider: boolean;
  sceneMonitor: boolean;
  postprocessing: boolean;
  showCulling: boolean;
}

export const useLevaRuntimeStore = create<LevaRuntimeState>(() => ({
  debugCamera: false,
  collider: false,
  sceneMonitor: false,
  postprocessing: true,
  showCulling: true,
}));
