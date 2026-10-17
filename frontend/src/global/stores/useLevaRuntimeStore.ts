import { create } from 'zustand';

interface LevaRuntimeState {
  debugCamera: boolean;
  collider: boolean;
  sceneMonitor: boolean;
  showCulling: boolean;
  showCullingBounds: boolean;
}

export const useLevaRuntimeStore = create<LevaRuntimeState>(() => ({
  debugCamera: false,
  collider: false,
  sceneMonitor: false,
  showCulling: true,
  showCullingBounds: false,
}));
