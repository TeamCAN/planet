import { usePlanetUiModeStore } from '@/features/ui/stores/usePlanetUiModeStore';
import '@/features/ui/styles/planet-ui-mode.css';

export function PlanetUiModeSwitch() {
  const mode = usePlanetUiModeStore((state) => state.mode);
  const toggleMode = usePlanetUiModeStore((state) => state.toggleMode);
  const isDevelopment = mode === 'development';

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
        <small>UI MODE</small>
        {isDevelopment ? '개발' : '인게임'}
      </span>
      <span className="planet-ui-mode-switch__action">
        {isDevelopment ? '게임 UI 보기' : '개발 UI 보기'}
      </span>
    </button>
  );
}
