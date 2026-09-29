import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';
import { usePlanetUiModeStore } from '@/features/ui/stores/usePlanetUiModeStore';
import { canUseDevelopmentMode } from '@/features/accounts/auth/adminAccess';

export function useDevelopmentMode() {
  const role = useAuthStore((state) => state.user?.role);
  const isGuest = useAuthStore((state) => state.isGuest);
  const useAdmin = useAuthStore((state) => state.useAdmin);
  const mode = usePlanetUiModeStore((state) => state.mode);
  return canUseDevelopmentMode(role, isGuest, useAdmin) && mode === 'development';
}
