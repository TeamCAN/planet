import { create } from 'zustand';

export interface UiManagerState {
  panels: Record<string, { visible: boolean }>;
  registerPanel: (id: string) => void;
  showPanel: (id: string) => void;
  hidePanel: (id: string) => void;
  togglePanel: (id: string) => void;
}

// Zustand store tracking visibility of registered UI panels, keyed by panel id.
export const useUiStore = create<UiManagerState>((set) => ({
  panels: {},

  // Registers a new panel as visible by default (called once when a Panel component mounts).
  registerPanel: (id) =>
    set((state) => ({
      panels: { ...state.panels, [id]: { visible: true } },
    })),

  showPanel: (id) =>
    set((state) => ({
      panels: { ...state.panels, [id]: { visible: true } },
    })),

  hidePanel: (id) =>
    set((state) => ({
      panels: { ...state.panels, [id]: { visible: false } },
    })),

  // Flips the panel's visible flag, defaulting to false if the panel hasn't been registered yet.
  togglePanel: (id) =>
    set((state) => ({
      panels: { ...state.panels, [id]: { visible: !state.panels[id]?.visible } },
    })),
}));
