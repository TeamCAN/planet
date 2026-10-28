import { useWeaponHudStore } from '@/features/weapon/stores/useWeaponHudStore';
import { usePlayerDeathStore } from '@/features/player/death/stores/usePlayerDeathStore';
import '@/features/ui/styles/reload-indicator.css';

export function ReloadIndicator() {
  const isReloading = useWeaponHudStore(state => state.isReloading);
  const alive = usePlayerDeathStore(state => state.status === 'alive');

  if (!isReloading || !alive) return null;

  return (
    <div className="reload-indicator">
      <span className="reload-indicator__spinner" aria-hidden="true" />
      <span className="reload-indicator__label" role="status">Reloading</span>
    </div>
  );
}
