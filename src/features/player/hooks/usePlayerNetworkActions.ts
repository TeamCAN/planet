import { useRef, useCallback } from 'react';
import type { RefObject } from 'react';
import type { DataConnection } from 'peerjs';
import { usePeerDispatcher } from '@/features/network/hooks/usePeerDispatcher';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import { useRemoteSnowballStore } from '@/features/snowball/stores/useRemoteSnowballStore';
import { useChatStore } from '@/features/social/chat/stores/useChatStore';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { NETWORK_UPDATE_INTERVAL } from '@/features/network/constants';
import type {
    NetworkMessage,
    NetworkTransform,
    SnowballSyncPayload,
    InitialSyncPayload,
    NetworkRole,
} from '@/features/network/types';
import type { ChatMessage } from '@/features/social/chat/types';
import type { NameTagSyncPayload } from '@/features/nameTag/types';

/**
 * 메시지 타입 → 핸들러 레지스트리
 *
 * 새 메시지 타입 추가 시 이 객체에 한 줄만 추가하면 됨.
 * handleMessage 함수 자체는 수정할 필요 없음.
 */
const MESSAGE_HANDLERS: Partial<Record<
    NetworkMessage['type'],
    (data: unknown, peerId: string) => void
>> = {
    transform: (data, peerId) =>
        useRemotePlayerStore.getState().updateRemotePlayer(peerId, data as NetworkTransform),

    snowballSync: (data) =>
        useRemoteSnowballStore.getState().updateSnowball(data as SnowballSyncPayload),

    chat: (data) =>
        useChatStore.getState().addMessage(data as ChatMessage),

    nameTagSync: (data) =>
        useNameTagStore.getState().applySync(data as NameTagSyncPayload),

    // 신규 클라이언트가 호스트로부터 받는 전체 상태 스냅샷
    initialSync: (data) => {
        const payload = data as InitialSyncPayload;
        Object.entries(payload.players).forEach(([peerId, transform]) =>
            useRemotePlayerStore.getState().updateRemotePlayer(peerId, transform)
        );
        Object.values(payload.snowballs).forEach(snowball =>
            useRemoteSnowballStore.getState().updateSnowball(snowball)
        );
        Object.values(payload.nameTags).forEach(nameTag =>
            useNameTagStore.getState().applySync(nameTag)
        );
    },
};

/**
 * 플레이어 관련 네트워크 액션 훅
 * - usePeerDispatcher를 사용해 브로드캐스트/단방향 전송
 * - 수신 메시지 라우팅은 MESSAGE_HANDLERS 레지스트리에 위임
 * - role === 'host'일 때 수신 메시지를 sender 제외 전체에 릴레이 (Super-Peer)
 */
export const usePlayerNetworkActions = (
    peerIdRef: RefObject<string>,
    roleRef: RefObject<NetworkRole>,
) => {
    const dispatcher = usePeerDispatcher();
    const { connectionsRef, broadcast, sendTo, broadcastExcept } = dispatcher;
    const lastSendTimeRef = useRef<number>(0);
    const lastSnowballSendTimeRef = useRef<number>(0);

    /**
     * 수신 메시지 디스패치
     * - senderId가 있으면 실제 발신자를 기준으로 핸들러 실행 (릴레이된 메시지 대응)
     * - role === 'host'이면 sender를 제외한 모든 피어에게 릴레이
     */
    const handleMessage = useCallback((data: unknown, connPeerId: string) => {
        const msg = data as NetworkMessage;
        const effectivePeerId = msg.senderId ?? connPeerId;
        MESSAGE_HANDLERS[msg.type]?.(msg.data, effectivePeerId);
        if (roleRef.current === 'host' && msg.type !== 'initialSync') {
            broadcastExcept(connPeerId, { ...msg, senderId: effectivePeerId });
        }
    }, [roleRef, broadcastExcept]);

    /** 로컬 플레이어 Transform을 모든 피어에게 브로드캐스트 (20Hz throttle) */
    const syncTransform = useCallback((
        position: { x: number; y: number; z: number },
        quaternion: { x: number; y: number; z: number; w: number },
    ) => {
        if (connectionsRef.current.size === 0) return;
        const now = Date.now();
        if (now - lastSendTimeRef.current < NETWORK_UPDATE_INTERVAL) return;
        lastSendTimeRef.current = now;
        broadcast({ type: 'transform', data: { position, rotation: quaternion } });
    }, [connectionsRef, broadcast]);

    /** 눈덩이 상태를 모든 피어에게 브로드캐스트 (20Hz throttle) */
    const syncSnowball = useCallback((payload: SnowballSyncPayload) => {
        if (connectionsRef.current.size === 0) return;
        const now = Date.now();
        if (now - lastSnowballSendTimeRef.current < NETWORK_UPDATE_INTERVAL) return;
        lastSnowballSendTimeRef.current = now;
        broadcast({ type: 'snowballSync', data: payload });
    }, [connectionsRef, broadcast]);

    /** 채팅 메시지 전송 (whisper는 단방향, 나머지는 브로드캐스트) */
    const syncChat = useCallback((message: ChatMessage) => {
        if (connectionsRef.current.size === 0) return;
        const msg: NetworkMessage = { type: 'chat', data: message };
        if (message.channel === 'whisper' && message.targetId) {
            sendTo(message.targetId, msg);
        } else {
            broadcast(msg);
        }
    }, [connectionsRef, broadcast, sendTo]);

    /** 내 이름표를 모든 피어에게 브로드캐스트 */
    const syncNameTag = useCallback((displayName: string) => {
        if (connectionsRef.current.size === 0 || !peerIdRef.current) return;
        const payload: NameTagSyncPayload = {
            peerId: peerIdRef.current,
            displayName,
            updatedAt: Date.now(),
        };
        broadcast({ type: 'nameTagSync', data: payload });
    }, [connectionsRef, broadcast, peerIdRef]);

    /** 신규 연결 피어에게 내 이름표를 단방향 전송 */
    const sendNameTagTo = useCallback((conn: DataConnection) => {
        const { localName } = useNameTagStore.getState();
        if (!peerIdRef.current) return;
        const payload: NameTagSyncPayload = {
            peerId: peerIdRef.current,
            displayName: localName,
            updatedAt: Date.now(),
        };
        try { conn.send({ type: 'nameTagSync', data: payload }); } catch (_) { /* ignore */ }
    }, [peerIdRef]);

    /** 호스트가 신규 클라이언트에게 현재 게임 상태 전체를 전송 */
    const sendInitialSyncTo = useCallback((conn: DataConnection) => {
        const players = useRemotePlayerStore.getState().remotePlayers;
        const snowballs = useRemoteSnowballStore.getState().snowballs;
        const rawNameTags = useNameTagStore.getState().nameTags;
        const nameTags: Record<string, NameTagSyncPayload> = {};
        Object.entries(rawNameTags).forEach(([peerId, meta]) => {
            nameTags[peerId] = { peerId, displayName: meta.displayName, updatedAt: meta.updatedAt };
        });
        const payload: InitialSyncPayload = { players, snowballs, nameTags };
        try { conn.send({ type: 'initialSync', data: payload }); } catch (_) { /* ignore */ }
    }, []);

    return {
        connectionsRef,
        handleMessage,
        syncTransform,
        syncSnowball,
        syncChat,
        syncNameTag,
        sendNameTagTo,
        sendInitialSyncTo,
    };
};
