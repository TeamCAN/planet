// The kinds of pickup items that can appear in the world.
export type ItemType = 'SPEED_BOOST' | 'SNOWBALL_GROW' | 'HANDLING' | 'DUMMY_DROP' | 'DUMMY_DROP_ELITE' | 'HEALTH_PACK' | 'GRENADE_PACK';

// 행성 표면에 고정된 아이템 자리. 절차 배치에서 결정론적으로 만들어진다.
export interface ItemSlot {
  id: string;
  type: ItemType;
  position: [number, number, number];
  up: [number, number, number];
}

// 슬롯의 현재 상태. 위치는 슬롯이 들고 있으므로 여기엔 없다.
export interface ItemSlotState {
  // 마지막으로 획득된 시각(Date.now() / 1000). 아직 한 번도 안 먹혔으면 null.
  pickedAt: number | null;
  // 획득한 플레이어 id (로컬 획득이면 자신의 peerId)
  pickedBy: string | null;
}

// 서버 권한 전투에서 생성된 드롭 아이템
export interface SpawnedItem {
  id: string;
  type: ItemType;
  position: [number, number, number];
  up: [number, number, number];
  active: boolean;
  respawnAt: number | null; // Date.now() / 1000 at pickup time
  respawnable?: boolean;
}
