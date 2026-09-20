import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { useWorld } from 'koota/react';
import type { Entity } from 'koota';
import { SnowballHit } from '@/core/events/SnowballHit';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { clearPlayerStuns, stunPlayer } from '@/features/player/playerStun';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import {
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
import { useSnowballStore } from '@/features/snowball/stores/useSnowballStore';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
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
        processPlayerDamageSystem();
        const replace = consumeWorldReplacement();
        const processedImpacts = processedImpactsRef.current;
        if (replace) {
            processedImpacts.clear();
            clearPlayerStuns();
        }
        for (const impact of pendingSnowballImpacts.splice(0)) {
            if (typeof impact.targetPeerId !== 'string' || !impact.targetPeerId ||
                typeof impact.id !== 'string' || !impact.hitPosition ||
                !impact.direction || !Object.values(impact.direction).every(Number.isFinite) ||
                !Number.isFinite(impact.impactRadius) || !Number.isFinite(impact.impactSpeed) ||
                !Object.values(impact.hitPosition).every(Number.isFinite) ||
                impact.impactRadius <= 0 || impact.impactSpeed < 0 || impact.wasDashing !== true) continue;
            const key = `${impact.senderId}:${impact.id}`;
            if (processedImpacts.has(key)) continue;
            const localTarget = impact.targetPeerId === useNetworkStore.getState().playerId;
            if (localTarget && useSnowballStore.getState().invulnerableUntil > Date.now()) {
                processedImpacts.add(key);
                continue;
            }
            const scene = useSceneStore.getState().currentScene;
            let player: Entity | null = null;
            if (localTarget && (scene === 'SNOW' || scene === 'PLANET')) {
                world.query(IsPlayer, CharacterRef).updateEach((_, entity) => { player = entity; });
                if (!player) {
                    pendingSnowballImpacts.push(impact);
                    continue;
                }
            }
            processedImpacts.add(key);
            if (processedImpacts.size > 256) processedImpacts.delete(processedImpacts.values().next().value!);
            stunPlayer(impact.targetPeerId);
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
            pendingPeerRemovals.size === 0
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
        pendingRemoteSnowballs.forEach((payload, peerId) => {
            remoteNetworkSnowballs.set(peerId, payload);
        });
        updateSnowballs(pendingRemoteSnowballs);
        pendingNameTags.forEach((payload) => {
            applySync(payload);
        });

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
