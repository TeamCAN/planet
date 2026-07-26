import { useFrame } from '@react-three/fiber';
import { pendingPeerRemovals } from '@/features/network/networkEventQueue';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import { useRemoteSnowballStore } from '@/features/snowball/stores/useRemoteSnowballStore';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';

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
        if (pendingPeerRemovals.size === 0) return;

        const { removeRemotePlayer } = useRemotePlayerStore.getState();
        const { removeSnowball } = useRemoteSnowballStore.getState();
        const { removeNameTag } = useNameTagStore.getState();

        pendingPeerRemovals.forEach(peerId => {
            removeRemotePlayer(peerId);
            removeSnowball(peerId);
            removeNameTag(peerId);
        });
        pendingPeerRemovals.clear();
    }, 1);

    return null;
}
