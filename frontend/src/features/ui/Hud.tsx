import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { useShallow } from 'zustand/react/shallow';
import { StatusBar } from '@/features/ui/components/StatusBar';
import { PositionDisplay } from '@/features/ui/components/PositionDisplay';
import { Minimap, type MapMode } from '@/features/ui/components/Minimap';
import '@/features/ui/styles/hud.css';

export interface HudProps {
  className?: string;
  mapMode?: MapMode;
}

// Main game HUD overlay: shows player position, HP/MP/Stamina bars, and the minimap.
export function Hud({ className = '', mapMode = 'flat' }: HudProps) {
  const { health, maxHealth, mana, maxMana, stamina, maxStamina } = usePlayerStatsStore(useShallow(
    ({ health, maxHealth, mana, maxMana, stamina, maxStamina }) => ({ health, maxHealth, mana, maxMana, stamina, maxStamina }),
  ));

  return (
    <div className={`hud ${className}`}>
      {/* 좌측 상단 - 좌표 표시 */}
      <div className="hud-top-left">
        <PositionDisplay />
      </div>

      {/* 오른쪽 상단 - 상태 바들 */}
      <div className="hud-top-right">
        <StatusBar
          current={health}
          max={maxHealth}
          color="#e74c3c"
          label="HP"
          width={180}
          height={20}
        />
        <StatusBar
          current={mana}
          max={maxMana}
          color="#3498db"
          label="MP"
          width={180}
          height={18}
        />
        <StatusBar
          current={stamina}
          max={maxStamina}
          color="#f39c12"
          label="Stamina"
          width={180}
          height={18}
        />
      </div>

      {/* 오른쪽 하단 - 미니맵 */}
      <div className="hud-bottom-right">
        <Minimap size={150} mode={mapMode} />
      </div>
    </div>
  );
}
