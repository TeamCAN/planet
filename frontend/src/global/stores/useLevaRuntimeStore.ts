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
  // The current WebGPU post-processing graph fails TSL validation and can
  // replace an otherwise valid scene render with a black output. Keep the
  // direct renderer active until that graph is independently repaired.
  postprocessing: false,
  showCulling: true,
}));
