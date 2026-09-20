import { button, useControls } from 'leva';
import { useWorld } from 'koota/react';
import { ITEM_TYPES } from '@/features/items/constants';
import { spawnDebugItemInFront } from '@/features/items/debugSlots';
import { useItemSpawnStore } from '@/features/items/stores/useItemSpawnStore';
import type { ItemType } from '@/features/items/types';

const ITEM_TYPE_OPTIONS = Object.fromEntries(ITEM_TYPES.map(type => [type, type]));

const renderInSnowScenes = (get: (path: string) => unknown) =>
  get('Runtime.scene') === 'SNOW' || get('Runtime.scene') === 'PLANET';

export const useItemLeva = () => {
  const world = useWorld();

  const { type } = useControls('Item', {
    type: { value: ITEM_TYPES[0] as ItemType, options: ITEM_TYPE_OPTIONS },
  }, { render: renderInSnowScenes, collapsed: true });

  useControls('Item', {
    // 플레이어 정면에 한 개 띄운다. 로컬 전용이라 다른 플레이어에게는 보이지 않는다.
    spawnInFront: button(() => {
      if (!spawnDebugItemInFront(world, type as ItemType)) {
        console.warn('[Item] 플레이어를 찾지 못해 디버그 아이템을 띄우지 못했습니다.');
      }
    }),
    clearDebugItems: button(() => useItemSpawnStore.getState().clearDebugSlots()),
  }, { render: renderInSnowScenes, collapsed: true }, [type, world]);
};
