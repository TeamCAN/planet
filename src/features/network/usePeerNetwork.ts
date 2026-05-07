import { useEffect, useRef, useState, useCallback } from 'react';
import Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import { create } from 'zustand';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import { useRemoteSnowballStore } from '@/features/snowball/stores/useRemoteSnowballStore';
import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';
import { updatePeerId } from '@/features/accounts/user/services/userService';
import { useGamePhaseStore } from '@/scenes/stores/useGamePhaseStore';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { usePlayerNetworkActions } from '@/features/player/hooks/usePlayerNetworkActions';
import type { ChatMessage } from '@/features/social/chat/types';
import type { SnowballSyncPayload } from './types';

// syncTransform, syncChat, syncNameTag, syncSnowball을 Canvas 안팎으로 공유하기 위한 전역 스토어
type SyncTransformFn = (
    position: { x: number; y: number; z: number },
    quaternion: { x: number; y: number; z: number; w: number },
) => void;
type SyncChatFn = (message: ChatMessage) => void;
type SyncNameTagFn = (displayName: string) => void;
type SyncSnowballFn = (payload: SnowballSyncPayload) => void;

export const useNetworkStore = create<{
    peerId: string;
    syncTransform: SyncTransformFn | null;
    syncChat: SyncChatFn | null;
    syncNameTag: SyncNameTagFn | null;
    syncSnowball: SyncSnowballFn | null;
}>(() => ({
    peerId: '',
    syncTransform: null,
    syncChat: null,
    syncNameTag: null,
    syncSnowball: null,
}));

export const usePeerNetwork = () => {
    const [peerId, setPeerId] = useState<string>('');
    const [connectionState, setConnectionState] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
    const [connectedPeers, setConnectedPeers] = useState<string[]>([]);

    const peerRef = useRef<Peer | null>(null);
    const peerIdRef = useRef<string>('');

    const { removeRemotePlayer } = useRemotePlayerStore();
    const {
        connectionsRef,
        handleMessage,
        syncTransform,
        syncSnowball,
        syncChat,
        syncNameTag,
        sendNameTagTo,
    } = usePlayerNetworkActions(peerIdRef);

    // === 연결 처리 (생명주기 관리만 담당) ===
    const handleConnection = useCallback((conn: DataConnection) => {
        connectionsRef.current.set(conn.peer, conn);
        setConnectedPeers(prev => [...prev, conn.peer]);
        setConnectionState('connected');

        // 신규 피어에게 내 이름표 즉시 전송
        if (conn.open) {
            sendNameTagTo(conn);
        } else {
            conn.once('open', () => sendNameTagTo(conn));
        }

        // 수신 메시지는 usePlayerNetworkActions의 handleMessage에 위임
        conn.on('data', (data) => handleMessage(data, conn.peer));

        conn.on('close', () => {
            console.log('[PeerJS] 연결 종료:', conn.peer);
            connectionsRef.current.delete(conn.peer);
            setConnectedPeers(prev => prev.filter(id => id !== conn.peer));
            removeRemotePlayer(conn.peer);
            useNameTagStore.getState().removeNameTag(conn.peer);
            // 연결 종료 시 해당 피어의 눈덩이도 제거
            useRemoteSnowballStore.getState().removeSnowball(conn.peer);
            if (connectionsRef.current.size === 0) {
                setConnectionState('disconnected');
            }
        });

        conn.on('error', (err: any) => {
            console.error('[PeerJS] 연결 에러:', conn.peer, err);
        });
    }, [connectionsRef, handleMessage, sendNameTagTo, removeRemotePlayer]);

    // === PeerJS 초기화 ===
    useEffect(() => {
        const peer = new Peer();
        peerRef.current = peer;

        peer.on('open', (id: string) => {
            console.log('[PeerJS] 내 Peer ID:', id);
            setPeerId(id);
            peerIdRef.current = id;

            // 전역 스토어에 peerId 저장 (게스트/로그인 유저 모두)
            useNetworkStore.setState({ peerId: id });

            // 게스트인 경우 guestId에도 동기화
            const { isGuest, guestInfo } = useGamePhaseStore.getState();
            if (isGuest && guestInfo) {
                useGamePhaseStore.setState({ guestInfo: { ...guestInfo, guestId: id } });
            }

            // 로그인 유저인 경우 Firebase에도 저장
            const uid = useAuthStore.getState().user?.uid;
            if (uid) updatePeerId(uid, id).catch(console.error);
        });

        peer.on('connection', (conn: DataConnection) => {
            console.log('[PeerJS] 들어오는 연결:', conn.peer);
            handleConnection(conn);
        });

        peer.on('error', (err: any) => {
            console.error('[PeerJS] 에러:', err);
        });

        return () => {
            connectionsRef.current.forEach(conn => conn.close());
            connectionsRef.current.clear();
            peer.destroy();
        };
    }, []);

    // === 다른 피어에 연결 ===
    const connectTo = useCallback((targetId: string) => {
        if (!peerRef.current) return;
        if (connectionsRef.current.has(targetId)) {
            console.log('[PeerJS] 이미 연결되어 있습니다:', targetId);
            return;
        }
        setConnectionState('connecting');
        console.log('[PeerJS] 연결 시도:', targetId);
        const conn = peerRef.current.connect(targetId);
        conn.on('open', () => {
            console.log('[PeerJS] 연결 성공:', targetId);
            handleConnection(conn);
        });
        conn.on('error', (err: any) => {
            console.error('[PeerJS] 연결 에러:', err);
            setConnectionState(connectionsRef.current.size > 0 ? 'connected' : 'disconnected');
        });
    }, [connectionsRef, handleConnection]);

    // === 특정 피어와 연결 끊기 ===
    const disconnectFrom = useCallback((targetId: string) => {
        const conn = connectionsRef.current.get(targetId);
        if (conn) {
            conn.close();
            connectionsRef.current.delete(targetId);
            setConnectedPeers(prev => prev.filter(id => id !== targetId));
            if (connectionsRef.current.size === 0) {
                setConnectionState('disconnected');
            }
        }
    }, [connectionsRef]);

    // === 전역 스토어에 액션 등록 ===
    useEffect(() => {
        useNetworkStore.setState({ syncTransform, syncChat, syncNameTag });
        if (peerId) useNetworkStore.setState({ peerId });
    }, [syncTransform, syncChat, syncNameTag, peerId]);

    return {
        peerId,
        connectTo,
        disconnectFrom,
        connectionState,
        connectedPeers,
        syncTransform,
        syncSnowball,
        syncChat,
        syncNameTag,
    };
};
