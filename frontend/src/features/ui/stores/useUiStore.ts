import { create } from 'zustand';

export interface UiManagerState {
  panels: Record<string, { visible: boolean }>;
  registerPanel: (id: string) => void;
  showPanel: (id: string) => void;
  hidePanel: (id: string) => void;
  togglePanel: (id: string) => void;
}

export const useUiStore = create<UiManagerState>((set) => ({
  panels: {},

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

  togglePanel: (id) =>
    set((state) => ({
      panels: { ...state.panels, [id]: { visible: !state.panels[id]?.visible } },
    })),
}));
