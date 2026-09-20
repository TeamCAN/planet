import { create } from 'zustand';
import { ITEM_SPAWN } from '../constants';
import type { ItemSlot, ItemSlotState } from '../types';

// 슬롯 위치는 결정론적으로 계산되므로(itemSlots.ts) 스토어는 "획득 기록"만 들고 있다.
// 리스폰도 기록의 나이로 판정하기 때문에 별도의 타이머나 리스폰 메시지가 필요 없다.
interface ItemSpawnState {
  pickups: Record<string, ItemSlotState>;
  // Leva 디버그 패널에서 임의로 띄운 아이템 (네트워크로 공유하지 않는다)
  debugSlots: ItemSlot[];
  registerPickup: (slotId: string, pickedAt: number, pickedBy: string | null) => void;
  addDebugSlot: (slot: ItemSlot) => void;
  clearDebugSlots: () => void;
  reset: () => void;
}

export const useItemSpawnStore = create<ItemSpawnState>((set) => ({
  pickups: {},
  debugSlots: [],

  // 로컬 획득과 원격 획득 모두 여기로 들어온다. 리스폰 뒤 다시 먹는 경우가 있으므로
  // 항상 "가장 최근" 기록이 이긴다. (이전 기록을 우선하면 두 번째 획득이 무시된다.)
  registerPickup: (slotId, pickedAt, pickedBy) => set((state) => {
    const existing = state.pickups[slotId];
    if (existing?.pickedAt != null && existing.pickedAt >= pickedAt) return state;
    return { pickups: { ...state.pickups, [slotId]: { pickedAt, pickedBy } } };
  }),

  addDebugSlot: (slot) => set((state) => ({
    debugSlots: [...state.debugSlots, slot],
    // 같은 id가 재사용될 수 있으니 이전 획득 기록은 지운다.
    pickups: { ...state.pickups, [slot.id]: { pickedAt: null, pickedBy: null } },
  })),

  clearDebugSlots: () => set({ debugSlots: [] }),

  reset: () => set({ pickups: {}, debugSlots: [] }),
}));

// 획득 기록이 리스폰 대기 시간을 넘겼는지 = 지금 필드에 있는지
export function isSlotActive(
  pickups: Record<string, ItemSlotState>,
  slotId: string,
  now: number,
): boolean {
  const pickup = pickups[slotId];
  if (!pickup || pickup.pickedAt == null) return true;
  return now - pickup.pickedAt >= ITEM_SPAWN.respawnDelay;
}
