import { create } from 'zustand';
import { useSnowballStore } from '@/features/snowball/stores/useSnowballStore';
import type { ItemType } from '../types';
import { ITEM_DURATION, ITEM_EFFECTS } from '../constants';

interface ItemEffectState {
  // 최대 속도에 곱하는 배수. 효과가 없을 때는 0이 아니라 1이다.
  speedBoostMultiplier: number;
  speedBonusTimer: number;
  snowballGrowFlashTimer: number;
  handlingActive: boolean;
  handlingTimer: number;

  applyEffect: (type: ItemType) => void;
  tick: (delta: number) => void;
  reset: () => void;
}

type ItemEffectHandler = () => void;

export const useItemEffectStore = create<ItemEffectState>((set, get) => {
  const effectHandlers: Record<ItemType, ItemEffectHandler> = {
    SPEED_BOOST: () => set({
      speedBoostMultiplier: ITEM_EFFECTS.SPEED_BOOST,
      speedBonusTimer: ITEM_DURATION.SPEED_BOOST,
    }),
    SNOWBALL_GROW: () => {
      // 반지름을 직접 건드리지 않고 기존 점수 보상 파이프라인에 태운다.
      // updateSnowballSystem이 다음 틱에 소비하면서 ECS와 HUD를 한 경로로 갱신한다.
      useSnowballStore.getState().queueScoreReward(ITEM_EFFECTS.SNOWBALL_GROW);
      set({ snowballGrowFlashTimer: 2.5 });
    },
    HANDLING: () => set({
      handlingActive: true,
      handlingTimer: ITEM_DURATION.HANDLING,
    }),
    // Experience crystals update progression through server snapshots, never local effect replay.
    DUMMY_DROP: () => {},
    DUMMY_DROP_ELITE: () => {},
    // 회복량은 서버가 체력 스냅샷으로 내려준다.
    HEALTH_PACK: () => {},
    // 보유 수는 서버가 성장 스냅샷으로 내려준다.
    GRENADE_PACK: () => {},
  };

  return {
    speedBoostMultiplier: 1,
    speedBonusTimer: 0,
    snowballGrowFlashTimer: 0,
    handlingActive: false,
    handlingTimer: 0,

    applyEffect: (type) => {
      effectHandlers[type]();
    },

    tick: (delta) => {
      const s = get();
      const updates: Partial<ItemEffectState> = {};

      if (s.speedBonusTimer > 0) {
        const t = Math.max(0, s.speedBonusTimer - delta);
        updates.speedBonusTimer = t;
        if (t === 0) updates.speedBoostMultiplier = 1;
      }

      if (s.snowballGrowFlashTimer > 0) {
        updates.snowballGrowFlashTimer = Math.max(0, s.snowballGrowFlashTimer - delta);
      }

      if (s.handlingTimer > 0) {
        const t = Math.max(0, s.handlingTimer - delta);
        updates.handlingTimer = t;
        if (t === 0) updates.handlingActive = false;
      }

      if (Object.keys(updates).length > 0) set(updates);
    },

    reset: () => set({
      speedBoostMultiplier: 1,
      speedBonusTimer: 0,
      snowballGrowFlashTimer: 0,
      handlingActive: false,
      handlingTimer: 0,
    }),
  };
});
