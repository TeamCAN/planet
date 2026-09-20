import { create } from 'zustand';
import type { ItemType } from '../types';
import { ITEM_DURATION, ITEM_EFFECTS } from '../constants';

interface ItemEffectState {
  speedBonus: number;
  speedBonusTimer: number;
  snowballGrowFlashTimer: number;
  freeTurnActive: boolean;
  freeTurnTimer: number;

  applyEffect: (type: ItemType) => void;
  tick: (delta: number) => void;
  reset: () => void;
}

type ItemEffectHandler = () => void;

export const useItemEffectStore = create<ItemEffectState>((set, get) => {
  const effectHandlers: Record<ItemType, ItemEffectHandler> = {
    SPEED_BOOST: () => set({
      speedBonus: ITEM_EFFECTS.SPEED_BOOST,
      speedBonusTimer: ITEM_DURATION.SPEED_BOOST,
    }),
    SNOWBALL_GROW: () => set({ snowballGrowFlashTimer: 2.5 }),
    FREE_TURN: () => set({
      freeTurnActive: true,
      freeTurnTimer: ITEM_DURATION.FREE_TURN,
    }),
    // Experience crystals update progression through server snapshots, never local effect replay.
    DUMMY_DROP: () => {},
    DUMMY_DROP_ELITE: () => {},
  };

  return {
    speedBonus: 0,
    speedBonusTimer: 0,
    snowballGrowFlashTimer: 0,
    freeTurnActive: false,
    freeTurnTimer: 0,

    applyEffect: (type) => {
      effectHandlers[type]();
    },

    tick: (delta) => {
      const s = get();
      const updates: Partial<ItemEffectState> = {};

      if (s.speedBonusTimer > 0) {
        const t = Math.max(0, s.speedBonusTimer - delta);
        updates.speedBonusTimer = t;
        if (t === 0) updates.speedBonus = 0;
      }

      if (s.snowballGrowFlashTimer > 0) {
        updates.snowballGrowFlashTimer = Math.max(0, s.snowballGrowFlashTimer - delta);
      }

      if (s.freeTurnTimer > 0) {
        const t = Math.max(0, s.freeTurnTimer - delta);
        updates.freeTurnTimer = t;
        if (t === 0) updates.freeTurnActive = false;
      }

      if (Object.keys(updates).length > 0) set(updates);
    },

    reset: () => set({
      speedBonus: 0,
      speedBonusTimer: 0,
      snowballGrowFlashTimer: 0,
      freeTurnActive: false,
      freeTurnTimer: 0,
    }),
  };
});
