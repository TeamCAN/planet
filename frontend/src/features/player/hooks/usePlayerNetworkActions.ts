import { useRef, useCallback } from 'react';
import type { RefObject } from 'react';
import type { DataConnection } from 'peerjs';
import { usePeerDispatcher } from '@/features/network/hooks/usePeerDispatcher';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import { useRemoteSnowballStore } from '@/features/snowball/stores/useRemoteSnowballStore';
import { useChatStore } from '@/features/social/chat/stores/useChatStore';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { SnowDepthField, useSnowImpactHillStore } from '@/features/planet/snow';
import * as THREE from 'three';
import type {
    InitialSyncPayload,
    NetworkMessage,
    NetworkRole,
    NetworkTransform,
    SnowImpactHillSyncPayload,
    SnowTrailSyncPayload,
    SnowballSyncPayload,
    WorldStateData,
} from '@/features/network/types';
import type { ChatMessage } from '@/features/social/chat/types';
import type { NameTagSyncPayload } from '@/features/nameTag/types';

// Converts THREE-style position/quaternion objects into plain serializable data for network transport.
const toPlainTransform = (
    position: { x: number; y: number; z: number },
    rotation: { x: number; y: number; z: number; w: number },
): NetworkTransform => ({
    position: { x: position.x, y: position.y, z: position.z },
    rotation: { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w },
});

// Writes a received transform into the remote player store, ignoring incomplete payloads.
const applyRemoteTransform = (peerId: string, transform: NetworkTransform) => {
    if (!transform?.position || !transform?.rotation) return;
    useRemotePlayerStore.getState().updateRemotePlayer(peerId, toPlainTransform(transform.position, transform.rotation));
};

const applySnowImpactHill = (payload: SnowImpactHillSyncPayload) => {
    useSnowImpactHillStore.getState().addHill(
        new THREE.Vector3(payload.position.x, payload.position.y, payload.position.z),
        payload.radius,
        payload.height,
        payload.thickness,
        payload.score,
        payload.id,
    );
};

const applySnowTrail = (payload: SnowTrailSyncPayload) => {
    const from = new THREE.Vector3(payload.from.x, payload.from.y, payload.from.z);
    const to = new THREE.Vector3(payload.to.x, payload.to.y, payload.to.z);
    SnowDepthField.update(to);
    SnowDepthField.stampTrail(from, to, payload.radius);
};

// Hook encapsulating the P2P sync logic for player transforms, snowballs, chat, and name tags,
// including host-side relaying/aggregation of messages between peers.
export const usePlayerNetworkActions = (
    peerIdRef: RefObject<string>,
    roleRef: RefObject<NetworkRole>,
) => {
    const { connectionsRef, broadcast, sendTo, broadcastExcept } = usePeerDispatcher();
    // Buffers of the latest per-peer transform/snowball updates awaiting the next host broadcast.
    const pendingTransformsRef = useRef<Map<string, NetworkTransform>>(new Map());
    const pendingSnowballsRef = useRef<Map<string, SnowballSyncPayload>>(new Map());
    const lastLocalTransformRef = useRef<NetworkTransform | null>(null);

    // Dispatches an incoming network message by type: applies world/initial sync state,
    // routes per-type updates to the relevant stores, and (if host) relays/batches messages to other peers.
    const handleMessage = useCallback((data: unknown, connPeerId: string) => {
        const msg = data as NetworkMessage;
        const effectivePeerId = msg.senderId ?? connPeerId;
        const myPeerId = peerIdRef.current;

        if (msg.type === 'worldState') {
            const { transforms, snowballs } = msg.data as WorldStateData;
            Object.entries(transforms).forEach(([peerId, transform]) => {
                if (peerId !== myPeerId) applyRemoteTransform(peerId, transform);
            });
            Object.values(snowballs).forEach((snowball) => {
                if (snowball.ownerPeerId !== myPeerId) {
                    useRemoteSnowballStore.getState().updateSnowball(snowball);
                }
            });
        } else if (msg.type === 'initialSync') {
            const payload = msg.data as InitialSyncPayload;
            Object.entries(payload.players).forEach(([peerId, transform]) => {
                if (peerId !== myPeerId) applyRemoteTransform(peerId, transform);
            });
            Object.values(payload.snowballs).forEach((snowball) => {
                if (snowball.ownerPeerId !== myPeerId) {
                    useRemoteSnowballStore.getState().updateSnowball(snowball);
                }
            });
            Object.values(payload.nameTags).forEach((nameTag) => {
                useNameTagStore.getState().applySync(nameTag);
            });
            payload.snowImpactHills?.forEach(applySnowImpactHill);
        } else {
            if (effectivePeerId === myPeerId) return;

            if (msg.type === 'transform') {
                applyRemoteTransform(effectivePeerId, msg.data as NetworkTransform);
            } else if (msg.type === 'playerLeave') {
                useRemotePlayerStore.getState().removeRemotePlayer(effectivePeerId);
                useRemoteSnowballStore.getState().removeSnowball(effectivePeerId);
            } else if (msg.type === 'snowballSync') {
                useRemoteSnowballStore.getState().updateSnowball(msg.data as SnowballSyncPayload);
            } else if (msg.type === 'snowImpactHill') {
                applySnowImpactHill(msg.data as SnowImpactHillSyncPayload);
            } else if (msg.type === 'snowTrail') {
                applySnowTrail(msg.data as SnowTrailSyncPayload);
            } else if (msg.type === 'chat') {
                useChatStore.getState().addMessage(msg.data as ChatMessage);
            } else if (msg.type === 'nameTagSync') {
                useNameTagStore.getState().applySync(msg.data as NameTagSyncPayload);
            }
        }

        if (roleRef.current === 'host' && msg.type !== 'initialSync') {
            if (msg.type === 'transform') {
                pendingTransformsRef.current.set(effectivePeerId, msg.data as NetworkTransform);
            } else if (msg.type === 'snowballSync') {
                pendingSnowballsRef.current.set(effectivePeerId, msg.data as SnowballSyncPayload);
            } else if (msg.type === 'playerLeave') {
                pendingTransformsRef.current.delete(effectivePeerId);
                pendingSnowballsRef.current.delete(effectivePeerId);
                useRemotePlayerStore.getState().removeRemotePlayer(effectivePeerId);
                useRemoteSnowballStore.getState().removeSnowball(effectivePeerId);
                broadcastExcept(connPeerId, { ...msg, senderId: effectivePeerId });
            } else {
                broadcastExcept(connPeerId, { ...msg, senderId: effectivePeerId });
            }
        }
    }, [roleRef, broadcastExcept, peerIdRef]);

    // Host-only: periodically flushes buffered transform/snowball updates as a single worldState broadcast.
    const flushWorldState = useCallback(() => {
        if (roleRef.current !== 'host') return;

        const pendingTransforms = pendingTransformsRef.current;
        const pendingSnowballs = pendingSnowballsRef.current;
        if (pendingTransforms.size === 0 && pendingSnowballs.size === 0) return;

        const transforms: Record<string, NetworkTransform> = {};
        pendingTransforms.forEach((transform, peerId) => {
            transforms[peerId] = toPlainTransform(transform.position, transform.rotation);
        });
        pendingTransforms.clear();

        const snowballs: Record<string, SnowballSyncPayload> = {};
        pendingSnowballs.forEach((snowball, peerId) => {
            snowballs[peerId] = snowball;
        });
        pendingSnowballs.clear();

        broadcast({ type: 'worldState', data: { transforms, snowballs } });
    }, [roleRef, broadcast]);

    // Broadcasts the local player's transform to peers and caches it for initial sync of new joiners.
    const syncTransform = useCallback((
        position: { x: number; y: number; z: number },
        quaternion: { x: number; y: number; z: number; w: number },
    ) => {
        lastLocalTransformRef.current = toPlainTransform(position, quaternion);
        if (connectionsRef.current.size === 0) return;
        broadcast({ type: 'transform', data: lastLocalTransformRef.current });
    }, [connectionsRef, broadcast]);

    const broadcastPlayerLeave = useCallback(() => {
        lastLocalTransformRef.current = null;
        if (connectionsRef.current.size === 0) return;
        broadcast({ type: 'playerLeave', data: null });
    }, [connectionsRef, broadcast]);

    const syncSnowball = useCallback((payload: SnowballSyncPayload) => {
        if (connectionsRef.current.size === 0) return;
        broadcast({ type: 'snowballSync', data: payload });
    }, [connectionsRef, broadcast]);

    const syncSnowImpactHill = useCallback((payload: SnowImpactHillSyncPayload) => {
        if (connectionsRef.current.size === 0) return;
        broadcast({ type: 'snowImpactHill', data: payload });
    }, [connectionsRef, broadcast]);

    const syncSnowTrail = useCallback((payload: SnowTrailSyncPayload) => {
        if (connectionsRef.current.size === 0) return;
        broadcast({ type: 'snowTrail', data: payload });
    }, [connectionsRef, broadcast]);

    // Sends a chat message: whispers go directly to the target peer, everything else is broadcast.
    const syncChat = useCallback((message: ChatMessage) => {
        if (connectionsRef.current.size === 0) return;
        const msg: NetworkMessage = { type: 'chat', data: message };
        if (message.channel === 'whisper' && message.targetId) {
            sendTo(message.targetId, msg);
        } else {
            broadcast(msg);
        }
    }, [connectionsRef, broadcast, sendTo]);

    // Broadcasts the local player's display name to all connected peers.
    const syncNameTag = useCallback((displayName: string) => {
        if (connectionsRef.current.size === 0 || !peerIdRef.current) return;
        const payload: NameTagSyncPayload = {
            peerId: peerIdRef.current,
            displayName,
            updatedAt: Date.now(),
        };
        broadcast({ type: 'nameTagSync', data: payload });
    }, [connectionsRef, broadcast, peerIdRef]);

    // Sends the local player's name tag directly to a single newly-connected peer.
    const sendNameTagTo = useCallback((conn: DataConnection) => {
        const { localName } = useNameTagStore.getState();
        if (!peerIdRef.current) return;
        const payload: NameTagSyncPayload = {
            peerId: peerIdRef.current,
            displayName: localName,
            updatedAt: Date.now(),
        };
        try {
            conn.send({ type: 'nameTagSync', data: payload });
        } catch {
            // Ignore transient PeerJS send failures while the connection settles.
        }
    }, [peerIdRef]);

    // Sends a full snapshot (players, snowballs, name tags) to a newly-connected peer so it can catch up.
    const sendInitialSyncTo = useCallback((conn: DataConnection) => {
        const players = { ...useRemotePlayerStore.getState().remotePlayers };
        if (peerIdRef.current && lastLocalTransformRef.current) {
            players[peerIdRef.current] = lastLocalTransformRef.current;
        }
        const snowballs = useRemoteSnowballStore.getState().snowballs;
        const rawNameTags = useNameTagStore.getState().nameTags;
        const nameTags: Record<string, NameTagSyncPayload> = {};

        Object.entries(rawNameTags).forEach(([peerId, meta]) => {
            nameTags[peerId] = { peerId, displayName: meta.displayName, updatedAt: meta.updatedAt };
        });

        const snowImpactHills = useSnowImpactHillStore.getState().hills.map((hill): SnowImpactHillSyncPayload => ({
            id: hill.id,
            position: { x: hill.position.x, y: hill.position.y, z: hill.position.z },
            radius: hill.radius,
            height: hill.height,
            thickness: hill.thickness,
            score: hill.score,
            sourcePeerId: peerIdRef.current,
        }));

        const payload: InitialSyncPayload = { players, snowballs, nameTags, snowImpactHills };
        try {
            conn.send({ type: 'initialSync', data: payload });
        } catch {
            // Ignore transient PeerJS send failures while the connection settles.
        }
    }, [peerIdRef]);

    return {
        connectionsRef,
        handleMessage,
        flushWorldState,
        syncTransform,
        syncSnowball,
        syncSnowImpactHill,
        syncSnowTrail,
        syncChat,
        syncNameTag,
        broadcastPlayerLeave,
        sendNameTagTo,
        sendInitialSyncTo,
    };
};
