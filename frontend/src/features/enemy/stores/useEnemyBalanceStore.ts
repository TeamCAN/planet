import { create } from 'zustand';

/** Server balance document section (DedicatedRoomRuntime EnemyBalance.toDocument().enemy). */
export type EnemyBalanceSection = Record<string, unknown>;

export interface EnemyBalanceStatePayload {
  enemy: EnemyBalanceSection;
  error?: string;
}

interface EnemyBalanceState {
  // null until the server has answered, so the panel never saves placeholder values.
  enemy: EnemyBalanceSection | null;
  error: string | null;
  receivedAt: number;
  receive: (payload: EnemyBalanceStatePayload) => void;
  reset: () => void;
}

export const useEnemyBalanceStore = create<EnemyBalanceState>((set) => ({
  enemy: null,
  error: null,
  receivedAt: 0,
  receive: (payload) => set({ enemy: payload.enemy, error: payload.error ?? null, receivedAt: Date.now() }),
  reset: () => set({ enemy: null, error: null, receivedAt: 0 }),
}));
