import { getCachedPlanetObjectPlacements } from '@/features/planet/objects/proceduralPlacement';
import { ITEM_SLOT_COUNT, getItemPlacementOptions } from './itemPlacementConfig';
import { ITEM_SPAWN, ITEM_TYPES, ITEM_TYPE_WEIGHTS } from './constants';
import type { ItemSlot, ItemType } from './types';

let cachedSlots: ItemSlot[] | null = null;

function pickType(random: number): ItemType {
  const total = ITEM_TYPES.reduce((sum, type) => sum + ITEM_TYPE_WEIGHTS[type], 0);
  let cursor = random * total;
  for (const type of ITEM_TYPES) {
    cursor -= ITEM_TYPE_WEIGHTS[type];
    if (cursor <= 0) return type;
  }
  return ITEM_TYPES[ITEM_TYPES.length - 1];
}

/**
 * 행성 표면에 고정된 아이템 슬롯 목록.
 *
 * 나무/바위와 같은 절차 배치 격자에서 뽑히므로 모든 클라이언트가 동일한 좌표를
 * 계산한다. 따라서 위치는 네트워크로 주고받지 않고 "누가 언제 먹었는지"만 공유하면 된다.
 * 지형 워커가 배치를 넘겨주기 전이면 빈 배열을 돌려준다.
 */
export function getItemSlots(): ItemSlot[] {
  if (cachedSlots) return cachedSlots;

  const placements = getCachedPlanetObjectPlacements(getItemPlacementOptions());
  if (!placements?.length) return [];

  // 후보는 황금각 나선 순서라, 균등 간격으로 추리면 행성 전체에 고르게 퍼진다.
  const stride = Math.max(1, Math.floor(placements.length / ITEM_SLOT_COUNT));
  const slots: ItemSlot[] = [];

  for (let index = 0; index < placements.length && slots.length < ITEM_SLOT_COUNT; index += stride) {
    const placement = placements[index];
    const [nx, ny, nz] = placement.normal;
    const [px, py, pz] = placement.position;
    slots.push({
      id: `item-${placement.id}`,
      type: pickType(placement.variantRandom),
      // 표면에서 법선 방향으로 살짝 띄운다.
      position: [
        px + nx * ITEM_SPAWN.floatHeight,
        py + ny * ITEM_SPAWN.floatHeight,
        pz + nz * ITEM_SPAWN.floatHeight,
      ],
      up: [nx, ny, nz],
    });
  }

  cachedSlots = slots;
  return slots;
}

// 지형이 다시 생성되는 경우(테스트/씬 전환)를 위한 초기화 훅
export function clearItemSlotCache(): void {
  cachedSlots = null;
}
