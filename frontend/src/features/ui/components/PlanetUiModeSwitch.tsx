import { usePlanetUiModeStore } from '@/features/ui/stores/usePlanetUiModeStore';
import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';
import { canUseDevelopmentMode } from '@/features/accounts/auth/adminAccess';
import '@/features/ui/styles/planet-ui-mode.css';

export function PlanetUiModeSwitch() {
  const role = useAuthStore((state) => state.user?.role);
  const isGuest = useAuthStore((state) => state.isGuest);
  const useAdmin = useAuthStore((state) => state.useAdmin);
  const isBackendUnreachable = useAuthStore((state) => state.isBackendUnreachable);
  const mode = usePlanetUiModeStore((state) => state.mode);
  const toggleMode = usePlanetUiModeStore((state) => state.toggleMode);
  const isDevelopment = mode === 'development';

  if (!canUseDevelopmentMode(role, isGuest, useAdmin, isBackendUnreachable)) return null;

  return (
    <button
      className={`planet-ui-mode-switch${isDevelopment ? ' planet-ui-mode-switch--development' : ''}`}
      type="button"
      onClick={toggleMode}
      aria-label={`${isDevelopment ? '인게임' : '개발'} UI로 전환`}
      aria-pressed={isDevelopment}
      title="임시 UI 모드 전환"
    >
      <span className="planet-ui-mode-switch__indicator" aria-hidden="true" />
      <span className="planet-ui-mode-switch__label">
        <small>INTERFACE</small>
        {isDevelopment ? '개발 모드' : '탐사 모드'}
      </span>
      <span className="planet-ui-mode-switch__action">
        {isDevelopment ? '탐사 인터페이스로 전환' : '개발 도구로 전환'}
      </span>
    </button>
  );
}
