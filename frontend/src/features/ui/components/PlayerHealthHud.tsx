import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { StatusBar } from '@/features/ui/components/StatusBar';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';
import '@/features/ui/styles/player-health-hud.css';

export function PlayerHealthHud() {
  const health = usePlayerStatsStore((state) => state.health);
  const maxHealth = usePlayerStatsStore((state) => state.maxHealth);

  return (
    <div className={`player-health-hud${isMobileBrowser() ? ' player-health-hud--touch' : ''}`}>
      <StatusBar
        current={health}
        max={maxHealth}
        color="#e4483d"
        backgroundColor="rgba(20, 10, 8, 0.72)"
        label="HP"
        width={220}
        height={18}
      />
    </div>
  );
}
