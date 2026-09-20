import { create } from 'zustand';
import { ITEM_SPAWN } from '../constants';
import type { ItemSlotState } from '../types';

// 슬롯 위치는 결정론적으로 계산되므로(itemSlots.ts) 스토어는 "획득 기록"만 들고 있다.
// 리스폰도 기록의 나이로 판정하기 때문에 별도의 타이머나 리스폰 메시지가 필요 없다.
interface ItemSpawnState {
  pickups: Record<string, ItemSlotState>;
  registerPickup: (slotId: string, pickedAt: number, pickedBy: string | null) => void;
  hydratePickups: (pickups: Record<string, ItemSlotState>) => void;
  reset: () => void;
}

export const useItemSpawnStore = create<ItemSpawnState>((set) => ({
  pickups: {},

  // 로컬 획득과 원격 획득 모두 여기로 들어온다. 더 이른 기록이 이기도록 해
  // 지연으로 순서가 뒤바뀌어도 모든 클라이언트가 같은 상태로 수렴한다.
  registerPickup: (slotId, pickedAt, pickedBy) => set((state) => {
    const existing = state.pickups[slotId];
    if (existing?.pickedAt != null && existing.pickedAt <= pickedAt) return state;
    return { pickups: { ...state.pickups, [slotId]: { pickedAt, pickedBy } } };
  }),

  // initialSync로 받은 방 전체 획득 기록을 덮어쓴다.
  hydratePickups: (pickups) => set({ pickups }),

  reset: () => set({ pickups: {} }),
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
