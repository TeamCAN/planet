import { create } from 'zustand';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';

interface SpawnProtectionState {
  protectedPlayers: Record<string, true>;
  protect: (remainingMsByPlayer: Record<string, number>) => void;
  clear: () => void;
}

const expiryTimers = new Map<string, ReturnType<typeof setTimeout>>();

// 스폰 무적 중인 플레이어 목록. 지속 시간은 서버(EMBER_SPAWN_PROTECTION_MS)가 정하고
// 클라이언트는 받은 남은 시간만큼만 표시·피해 예측에 반영한다.
export const useSpawnProtectionStore = create<SpawnProtectionState>((set) => ({
  protectedPlayers: {},
  protect: (remainingMsByPlayer) => {
    const granted = Object.entries(remainingMsByPlayer).filter(([, remainingMs]) => remainingMs > 0);
    if (granted.length === 0) return;

    granted.forEach(([playerId, remainingMs]) => {
      clearTimeout(expiryTimers.get(playerId));
      expiryTimers.set(playerId, setTimeout(() => {
        expiryTimers.delete(playerId);
        set((state) => {
          const { [playerId]: _expired, ...protectedPlayers } = state.protectedPlayers;
          return { protectedPlayers };
        });
      }, remainingMs));
    });
    set((state) => ({
      protectedPlayers: {
        ...state.protectedPlayers,
        ...Object.fromEntries(granted.map(([playerId]) => [playerId, true as const])),
      },
    }));
  },
  clear: () => {
    expiryTimers.forEach(clearTimeout);
    expiryTimers.clear();
    set({ protectedPlayers: {} });
  },
}));

export function isLocalPlayerSpawnProtected(): boolean {
  const playerId = useNetworkStore.getState().playerId;
  return Boolean(playerId && useSpawnProtectionStore.getState().protectedPlayers[playerId]);
}
