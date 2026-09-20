import { create } from 'zustand';
import type { ItemType } from '../types';
import { ITEM_DURATION, ITEM_EFFECTS } from '../constants';

// Zustand store shape for tracking currently-active item effects and their remaining durations.
interface ItemEffectState {
  speedBonus: number;
  speedBonusTimer: number;
  snowballGrowFlashTimer: number;  // 픽업 직후 잠깐 표시용, 0이 되면 HUD에서 숨김
  freeTurnActive: boolean;
  freeTurnTimer: number;

  applyEffect: (type: ItemType) => void;
  tick: (delta: number) => void;
  reset: () => void;
}

export const useItemEffectStore = create<ItemEffectState>((set, get) => ({
  speedBonus: 0,
  speedBonusTimer: 0,
  snowballGrowFlashTimer: 0,
  freeTurnActive: false,
  freeTurnTimer: 0,

  // Activate the effect corresponding to a picked-up item's type, (re)starting its timer.
  applyEffect: (type) => {
    if (type === 'SPEED_BOOST') {
      set({ speedBonus: ITEM_EFFECTS.SPEED_BOOST, speedBonusTimer: ITEM_DURATION.SPEED_BOOST });
    } else if (type === 'SNOWBALL_GROW') {
      // 눈덩이 반지름/rollingTime 갱신은 ItemField에서 applySnowballRadiusDelta로 처리
      // 여기서는 HUD flash 타이머만 설정
      set({ snowballGrowFlashTimer: 2.5 });
    } else if (type === 'FREE_TURN') {
      set({ freeTurnActive: true, freeTurnTimer: ITEM_DURATION.FREE_TURN });
    }
  },

  // Advance all active effect timers by delta, clearing an effect once its timer hits 0.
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

  // Clear all active effects back to their default (inactive) state.
  reset: () => set({
    speedBonus: 0,
    speedBonusTimer: 0,
    snowballGrowFlashTimer: 0,
    freeTurnActive: false,
    freeTurnTimer: 0,
  }),
}));