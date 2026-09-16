import { create } from 'zustand';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { pickDeathMessage } from '../deathMessages';
import type { DeathCause, DeathStatus, RespawnPlayerHandler, TriggerDeathOptions } from '../types';

interface PlayerDeathState {
  status: DeathStatus;
  respawnPending: boolean;
  approveRespawn: () => void;
  cause: DeathCause | null;
  message: string;
  autoRespawn: boolean;
  canRespawn: boolean;
  respawnHandler: RespawnPlayerHandler | null;
  triggerDeath: (cause: DeathCause, options?: TriggerDeathOptions) => boolean;
  respawnPlayer: () => boolean;
  setRespawnHandler: (handler: RespawnPlayerHandler | null) => void;
  clearRespawnHandler: (handler: RespawnPlayerHandler) => void;
  markAlive: () => void;
}

export const usePlayerDeathStore = create<PlayerDeathState>((set, get) => ({
  status: 'alive',
  respawnPending: false,
  cause: null,
  message: '',
  autoRespawn: false,
  canRespawn: false,
  respawnHandler: null,

  triggerDeath: (cause, options) => {
    if (get().status === 'dead') return false;

    set({
      status: 'dead',
      cause,
      message: pickDeathMessage(cause),
      autoRespawn: options?.autoRespawn ?? false,
    });

    return true;
  },

  respawnPlayer: () => {
    const state = get();
    if (state.status !== 'dead' || !state.respawnHandler) return false;

    const network = useNetworkStore.getState();
    if (network.roomId) {
      if (network.connectionState !== 'connected' || !network.requestPlayerRespawn) return false;
      set({ respawnPending: true });
      network.requestPlayerRespawn();
      return false;
    }

    const didRespawn = state.respawnHandler();
    if (!didRespawn) return false;

    state.markAlive();
    return true;
  },

  approveRespawn: () => {
    const state = get();
    if (!state.respawnPending || state.status !== 'dead' || !state.respawnHandler) return;
    if (state.respawnHandler()) state.markAlive();
  },

  setRespawnHandler: (handler) =>
    set({
      canRespawn: !!handler,
      respawnHandler: handler,
    }),

  clearRespawnHandler: (handler) => {
    if (get().respawnHandler !== handler) return;

    set({
      canRespawn: false,
      respawnHandler: null,
    });
  },

  markAlive: () =>
    set({
      status: 'alive',
      respawnPending: false,
      cause: null,
      message: '',
      autoRespawn: false,
    }),
}));
