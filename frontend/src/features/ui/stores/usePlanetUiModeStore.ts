import { create } from 'zustand';
import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';
import { canUseDevelopmentMode } from '@/features/accounts/auth/adminAccess';

export type PlanetUiMode = 'game' | 'development';

interface PlanetUiModeState {
  mode: PlanetUiMode;
  setMode: (mode: PlanetUiMode) => void;
  toggleMode: () => void;
}

function canCurrentUserUseDevelopmentMode() {
  const { user, isGuest, useAdmin, isBackendUnreachable } = useAuthStore.getState();
  return canUseDevelopmentMode(user?.role, isGuest, useAdmin, isBackendUnreachable);
}

export const usePlanetUiModeStore = create<PlanetUiModeState>((set) => ({
  mode: 'game',
  setMode: (mode) => set({ mode: canCurrentUserUseDevelopmentMode() ? mode : 'game' }),
  toggleMode: () => set((state) => ({
    mode: canCurrentUserUseDevelopmentMode() && state.mode === 'game' ? 'development' : 'game',
  })),
}));

useAuthStore.subscribe((state, previousState) => {
  if (state.user?.uid !== previousState.user?.uid || state.user?.role !== previousState.user?.role
    || state.isGuest !== previousState.isGuest || state.useAdmin !== previousState.useAdmin
    || state.isBackendUnreachable !== previousState.isBackendUnreachable) {
    usePlanetUiModeStore.setState({ mode: 'game' });
  }
});
