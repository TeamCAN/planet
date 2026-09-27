import '@/features/ui/styles/planet-controls.css';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';

export function PlanetControlsHint() {
  if (isMobileBrowser()) return null;
  return (
    <aside className="planet-controls" aria-label="키보드 조작 안내">
      <div className="planet-controls__movement">
        <div className="planet-controls__wasd" aria-label="W, A, S, D">
          <kbd className="planet-keycap planet-controls__forward">W</kbd>
          <kbd className="planet-keycap">A</kbd>
          <kbd className="planet-keycap">S</kbd>
          <kbd className="planet-keycap">D</kbd>
        </div>
        <div className="planet-controls__copy">
          <span>이동 · 방향 전환</span>
          <small>W/S 전후 · A/D 회전</small>
        </div>
      </div>
      <div className="planet-controls__shortcuts">
        <span><kbd className="planet-keycap planet-keycap--wide">Space</kbd>점프</span>
        <span><kbd className="planet-keycap">Esc</kbd>메뉴</span>
      </div>
    </aside>
  );
}
