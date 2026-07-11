import { create } from 'zustand';
import { pickDeathMessage } from '../deathMessages';
import type { DeathCause, DeathStatus, TriggerDeathOptions } from '../types';

interface PlayerDeathState {
  status: DeathStatus;
  cause: DeathCause | null;
  message: string;
  autoRespawn: boolean;
  triggerDeath: (cause: DeathCause, options?: TriggerDeathOptions) => boolean;
  markAlive: () => void;
}

export const usePlayerDeathStore = create<PlayerDeathState>((set, get) => ({
  status: 'alive',
  cause: null,
  message: '',
  autoRespawn: false,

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

  markAlive: () =>
    set({
      status: 'alive',
      cause: null,
      message: '',
      autoRespawn: false,
    }),
}));
