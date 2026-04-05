import { useRef, useCallback } from 'react';
import type { RefObject } from 'react';
import type { DataConnection } from 'peerjs';
import { usePeerDispatcher } from '@/features/network/hooks/usePeerDispatcher';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import { useChatStore } from '@/features/social/chat/stores/useChatStore';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { NETWORK_UPDATE_INTERVAL } from '@/features/network/constants';
import type { NetworkMessage, NetworkTransform } from '@/features/network/types';
import type { ChatMessage } from '@/features/social/chat/types';
import type { NameTagSyncPayload } from '@/features/nameTag/types';
import { useSnowballStore, type SnowballData } from '@/features/snowball/stores/useSnowballStore';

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

    chat: (data) =>
        useChatStore.getState().addMessage(data as ChatMessage),

    nameTagSync: (data) =>
        useNameTagStore.getState().applySync(data as NameTagSyncPayload),

    snowballSync: (data) => {
        const payload = data as { peerId: string } & SnowballData;
        useSnowballStore.getState().updateSnowball(payload.peerId, {
            position: payload.position,
            rotation: payload.rotation,
            radius: payload.radius,
        });
    },
};

/**
 * 플레이어 관련 네트워크 액션 훅
 * - usePeerDispatcher를 사용해 브로드캐스트/단방향 전송
 * - 수신 메시지 라우팅은 MESSAGE_HANDLERS 레지스트리에 위임
 */
export const usePlayerNetworkActions = (peerIdRef: RefObject<string>) => {
    const dispatcher = usePeerDispatcher();
    const { connectionsRef, broadcast, sendTo } = dispatcher;
    const lastSendTimeRef = useRef<number>(0);

    /**
     * 수신 메시지 디스패치
     * 타입에 해당하는 핸들러를 MESSAGE_HANDLERS에서 찾아 실행.
     * 새 타입 추가 시 MESSAGE_HANDLERS만 수정.
     */
    const handleMessage = useCallback((data: unknown, peerId: string) => {
        const msg = data as NetworkMessage;
        MESSAGE_HANDLERS[msg.type]?.(msg.data, peerId);
    }, []);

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

    /** 내 눈덩이 정보를 모든 피어에게 브로드캐스트 */
    const syncSnowball = useCallback((
        peerId: string,
        position: { x: number; y: number; z: number },
        rotation: { x: number; y: number; z: number; w: number },
        radius: number,
    ) => {
        if (connectionsRef.current.size === 0) return;
        broadcast({ type: 'snowballSync', data: { peerId, position, rotation, radius } });
    }, [connectionsRef, broadcast]);

    return { connectionsRef, handleMessage, syncTransform, syncChat, syncNameTag, sendNameTagTo, syncSnowball };
};
