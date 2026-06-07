import { create } from 'zustand';

interface LoadingState {
  isTransitionComplete: boolean; // 로딩창이 완전히 닫혔는지 여부
  setTransitionComplete: (complete: boolean) => void;
}

export const useLoadingStore = create<LoadingState>((set) => ({
  isTransitionComplete: false,
  setTransitionComplete: (complete) => set({ isTransitionComplete: complete }),
}));