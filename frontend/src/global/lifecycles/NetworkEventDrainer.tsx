import { useFrame } from '@react-three/fiber';
import {
    pendingItemDebugSpawns,
    pendingItemPickups,
    pendingNameTags,
    pendingPeerRemovals,
    pendingRemoteSnowballs,
    pendingRemoteTransforms,
} from '@/features/network/networkEventQueue';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import { useRemoteSnowballStore } from '@/features/snowball/stores/useRemoteSnowballStore';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { useItemSpawnStore } from '@/features/items/stores/useItemSpawnStore';
import { ITEM_SPAWN, ITEM_TYPES } from '@/features/items/constants';
import type { ItemType } from '@/features/items/types';
import {
    remoteNetworkSnowballs,
    remoteNetworkTransforms,
} from '@/features/player/remotePlayerRegistry';

/**
 * 피어 이탈 이벤트를 physics step 이후에 처리하는 Lifecycle 컴포넌트
 *
 * Socket 이탈 이벤트가 pendingPeerRemovals에 적재한 playerId를
 * priority 1 useFrame에서 소비해 Rapier panic을 방지한다.
 *
 * 실행 순서 (동일 rAF 내):
 *   1. physics step (priority -Infinity)
 *   2. 일반 useFrame (priority 0)
 *   3. 이 drainer (priority 1)  ← Zustand 업데이트 → React MessageChannel 예약
 *
 * React commit(MessageChannel task)은 다음 rAF 이전에 완료되므로
 * 다음 프레임의 physics step은 깨끗한 Rapier world에서 실행된다.
 */
export default function NetworkEventDrainer() {
    useFrame(() => {
        if (
            pendingRemoteTransforms.size === 0 &&
            pendingRemoteSnowballs.size === 0 &&
            pendingNameTags.size === 0 &&
            pendingPeerRemovals.size === 0 &&
            pendingItemPickups.length === 0 &&
            pendingItemDebugSpawns.length === 0
        ) return;

        const { updateRemotePlayers, removeRemotePlayer } = useRemotePlayerStore.getState();
        const { updateSnowballs, removeSnowball } = useRemoteSnowballStore.getState();
        const { applySync, removeNameTag } = useNameTagStore.getState();

        pendingRemoteTransforms.forEach((transform, peerId) => {
            remoteNetworkTransforms.set(peerId, transform);
        });
        updateRemotePlayers(pendingRemoteTransforms);
        pendingRemoteSnowballs.forEach((payload, peerId) => {
            remoteNetworkSnowballs.set(peerId, payload);
        });
        updateSnowballs(pendingRemoteSnowballs);
        pendingNameTags.forEach((payload) => {
            applySync(payload);
        });

        if (pendingItemDebugSpawns.length > 0) {
            const { addDebugSlot } = useItemSpawnStore.getState();
            pendingItemDebugSpawns.forEach(({ slotId, itemType, position, up }) => {
                if (!ITEM_TYPES.includes(itemType as ItemType)) return;
                addDebugSlot({
                    id: slotId,
                    type: itemType as ItemType,
                    position: [position.x, position.y, position.z],
                    up: [up.x, up.y, up.z],
                });
            });
            pendingItemDebugSpawns.length = 0;
        }

        if (pendingItemPickups.length > 0) {
            const { registerPickup } = useItemSpawnStore.getState();
            const now = Date.now() / 1000;
            pendingItemPickups.forEach(({ slotId, pickedBy, remainingMs }) => {
                // 보낸 쪽 시계를 믿지 않고 항상 내 시계로 환산한다.
                // 갓 도착한 획득은 지금 먹힌 것으로, initialSync 기록은 서버가 알려준 잔여 시간으로.
                const elapsed = remainingMs == null
                    ? 0
                    : ITEM_SPAWN.respawnDelay - remainingMs / 1000;
                registerPickup(slotId, now - elapsed, pickedBy ?? null);
            });
            pendingItemPickups.length = 0;
        }

        pendingPeerRemovals.forEach(peerId => {
            removeRemotePlayer(peerId);
            removeSnowball(peerId);
            removeNameTag(peerId);
            remoteNetworkTransforms.delete(peerId);
            remoteNetworkSnowballs.delete(peerId);
        });
        pendingRemoteTransforms.clear();
        pendingRemoteSnowballs.clear();
        pendingNameTags.clear();
        pendingPeerRemovals.clear();
    }, 1);

    return null;
}
