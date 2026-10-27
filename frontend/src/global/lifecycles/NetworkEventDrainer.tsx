import { useFrame } from '@react-three/fiber';
import { beginCpuSection, endCpuSection } from '@/global/utils/cpuFrameProfiler';
import { useRef } from 'react';
import { useWorld } from 'koota/react';
import type { Entity } from 'koota';
import { SnowballHit } from '@/core/events/SnowballHit';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { clearPlayerStuns } from '@/features/player/playerStun';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import {
    pendingItemDebugSpawns,
    pendingItemPickups,
    consumeWorldReplacement,
    pendingNameTags,
    pendingPeerRemovals,
    pendingRemoteSnowballs,
    pendingSnowballImpacts,
    pendingRemoteTransforms,
} from '@/features/network/networkEventQueue';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import { processPlayerDamageSystem } from '@/features/player/systems/processPlayerDamageSystem';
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
export default function NetworkEventDrainer({ active = true }: { active?: boolean }) {
    const world = useWorld();
    const processedImpactsRef = useRef(new Set<string>());
    useFrame(() => {
        if (!active) return;
        const scope = beginCpuSection('Network apply');
        try {
            processPlayerDamageSystem(world);
            const replace = consumeWorldReplacement();
            const processedImpacts = processedImpactsRef.current;
            if (replace) {
                processedImpacts.clear();
                clearPlayerStuns();
            }
            for (const impact of pendingSnowballImpacts.splice(0)) {
                // Rendering pauses in background tabs. Keep accepted knockback until the
                // physics loop resumes; score and invulnerability were applied on receipt.
                if (typeof impact.targetPeerId !== 'string' || !impact.targetPeerId ||
                    typeof impact.id !== 'string' || !impact.hitPosition ||
                    !impact.direction || !Object.values(impact.direction).every(Number.isFinite) ||
                    !Number.isFinite(impact.impactRadius) || !Number.isFinite(impact.impactSpeed) ||
                    !Object.values(impact.hitPosition).every(Number.isFinite) ||
                    impact.impactRadius <= 0 || impact.impactSpeed < 0 || impact.wasDashing !== true) continue;
                const key = `${impact.senderId}:${impact.id}`;
                if (processedImpacts.has(key)) continue;
                const localTarget = impact.targetPeerId === useNetworkStore.getState().playerId;
                const scene = useSceneStore.getState().currentScene;
                let player: Entity | null = null;
                if (localTarget && (scene === 'SNOW' || scene === 'PLANET')) {
                    world.query(IsPlayer, CharacterRef).updateEach((_, entity) => { player = entity; });
                }
                processedImpacts.add(key);
                if (processedImpacts.size > 256) processedImpacts.delete(processedImpacts.values().next().value!);
                if (!localTarget || (scene !== 'SNOW' && scene !== 'PLANET')) continue;
                if (player) {
                    world.spawn(SnowballHit({
                        ownerEntity: null,
                        ownerPeerId: impact.senderId,
                        targetEntity: player,
                        hitPosition: impact.hitPosition,
                        direction: impact.direction,
                        impactRadius: impact.impactRadius,
                        impactSpeed: impact.impactSpeed,
                        wasDashing: true,
                        authoritativeKnockback: Boolean(impact.targetPosition),
                        timestamp: Date.now(),
                        ownerProcessed: true,
                        targetProcessed: false,
                    }));
                }
            }

            if (
                !replace && pendingRemoteTransforms.size === 0 &&
                pendingRemoteSnowballs.size === 0 &&
                pendingNameTags.size === 0 &&
                pendingPeerRemovals.size === 0 &&
                pendingItemPickups.length === 0 &&
                pendingItemDebugSpawns.length === 0
            ) return;

            const { updateRemotePlayers, removeRemotePlayer } = useRemotePlayerStore.getState();
            const { updateSnowballs, removeSnowball } = useRemoteSnowballStore.getState();
            const { applySync, removeNameTag } = useNameTagStore.getState();

            if (replace) {
                remoteNetworkTransforms.clear();
                remoteNetworkSnowballs.clear();
                const players = useRemotePlayerStore.getState().remotePlayers;
                Object.keys(players).filter(id => !pendingRemoteTransforms.has(id)).forEach(removeRemotePlayer);
                Object.keys(useRemoteSnowballStore.getState().snowballs).forEach(removeSnowball);
                Object.keys(useNameTagStore.getState().nameTags).forEach(removeNameTag);
            }

            pendingRemoteTransforms.forEach((transform, peerId) => {
                remoteNetworkTransforms.set(peerId, transform);
            });
            updateRemotePlayers(pendingRemoteTransforms);
            const remoteHealth = useRemotePlayerStore.getState().remoteHealth;
            const aliveSnowballs = new Map([...pendingRemoteSnowballs].filter(([peerId]) => remoteHealth[peerId]?.hp !== 0));
            updateSnowballs(aliveSnowballs);
            aliveSnowballs.forEach((_, peerId) => {
                const normalized = useRemoteSnowballStore.getState().snowballs[peerId];
                if (normalized) remoteNetworkSnowballs.set(peerId, normalized);
            });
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
        } finally {
            endCpuSection(scope);
        }
    }, 1);

    return null;
}
