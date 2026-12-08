import {
  getCachedPlanetObjectPlacements,
  type PlanetObjectPlacement,
} from '@/features/planet/objects/proceduralPlacement';
import { getSnowyPlanetPlacementOptions } from '@/features/planet/objects/snowyPlanetObjectConfig';
import { getItemPlacementOptions, getItemSlotCount } from './itemPlacementConfig';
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

function toSlot(placement: PlanetObjectPlacement): ItemSlot {
  const [nx, ny, nz] = placement.normal;
  const [px, py, pz] = placement.position;

  return {
    id: `item-${placement.id}`,
    type: pickType(placement.variantRandom),
    // 표면에서 법선 방향으로 살짝 띄운다.
    position: [
      px + nx * ITEM_SPAWN.floatHeight,
      py + ny * ITEM_SPAWN.floatHeight,
      pz + nz * ITEM_SPAWN.floatHeight,
    ],
    up: [nx, ny, nz],
  };
}

/**
 * 행성 표면에 고정된 아이템 슬롯 목록.
 *
 * 나무/바위와 같은 절차 배치 파이프라인에서 뽑히므로 모든 클라이언트가 동일한 좌표를
 * 계산한다. 따라서 위치는 네트워크로 주고받지 않고 "누가 언제 먹었는지"만 공유하면 된다.
 * 지형 워커가 배치를 넘겨주기 전이면 빈 배열을 돌려준다.
 */
export function getItemSlots(): ItemSlot[] {
  if (cachedSlots) return cachedSlots;

  const placements = getCachedPlanetObjectPlacements(getItemPlacementOptions());
  if (!placements?.length) return [];

  // 목표 개수는 장식 오브젝트 수에서 역산한다(나무 그루 수의 약 2/3).
  // 장식 배치가 아직 없으면 개수를 셀 수 없다. 0을 넘기면 getItemSlotCount가 1을 돌려줘
  // 슬롯 하나짜리 행성이 cachedSlots에 영구 저장되므로, 확정될 때까지 비워둔 채 돌려준다.
  // (호출부인 useBaseItemSlots가 빈 배열인 동안 다시 물어본다.)
  const objects = getCachedPlanetObjectPlacements(getSnowyPlanetPlacementOptions());
  if (!objects?.length) return [];

  const targetCount = Math.min(placements.length, getItemSlotCount(objects.length));

  // 후보는 황금각 나선 순서라, 균등 간격으로 추리면 행성 전체에 고르게 퍼진다.
  const stride = Math.max(1, Math.floor(placements.length / targetCount));
  const slots: ItemSlot[] = [];
  for (let index = 0; index < placements.length && slots.length < targetCount; index += stride) {
    slots.push(toSlot(placements[index]));
  }

  cachedSlots = slots;
  return slots;
}

// 지형이 다시 생성되는 경우(테스트/씬 전환)를 위한 초기화 훅
export function clearItemSlotCache(): void {
  cachedSlots = null;
}
