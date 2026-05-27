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
import { roomService } from './services/RoomService';
import type { ChatMessage } from '@/features/social/chat/types';
import type { SnowballSyncPayload, NetworkRole } from './types';

type SyncTransformFn = (
    position: { x: number; y: number; z: number },
    quaternion: { x: number; y: number; z: number; w: number },
) => void;
type SyncChatFn = (message: ChatMessage) => void;
type SyncNameTagFn = (displayName: string) => void;
type SyncSnowballFn = (payload: SnowballSyncPayload) => void;
type FlushWorldStateFn = () => void;

// Canvas 안팎으로 공유하는 전역 스토어
export const useNetworkStore = create<{
    peerId: string;
    syncTransform: SyncTransformFn | null;
    syncChat: SyncChatFn | null;
    syncNameTag: SyncNameTagFn | null;
    syncSnowball: SyncSnowballFn | null;
    flushWorldState: FlushWorldStateFn | null;
}>(() => ({
    peerId: '',
    syncTransform: null,
    syncChat: null,
    syncNameTag: null,
    syncSnowball: null,
    flushWorldState: null,
}));

export const usePeerNetwork = () => {
    const [peerId, setPeerId] = useState<string>('');
    const [connectionState, setConnectionState] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
    const [connectedPeers, setConnectedPeers] = useState<string[]>([]);
    const [role, setRole] = useState<NetworkRole>('solo');
    const [roomId, setRoomId] = useState<string>('');

    const peerRef = useRef<Peer | null>(null);
    const peerIdRef = useRef<string>('');
    const roleRef = useRef<NetworkRole>('solo');
    const roomIdRef = useRef<string>('');
    const hostPeerIdRef = useRef<string>('');         // 클라이언트가 연결된 호스트의 PeerID
    const unsubscribeRoomRef = useRef<(() => void) | null>(null);

    const { removeRemotePlayer } = useRemotePlayerStore();
    const {
        connectionsRef,
        handleMessage,
        flushWorldState,
        syncTransform,
        syncSnowball,
        syncChat,
        syncNameTag,
        sendNameTagTo,
        sendInitialSyncTo,
    } = usePlayerNetworkActions(peerIdRef, roleRef);

    const updateRole = useCallback((newRole: NetworkRole) => {
        roleRef.current = newRole;
        setRole(newRole);
        // useNetworkStore.setState({ role: newRole });
    }, []);

    const updateRoomId = useCallback((newRoomId: string) => {
        roomIdRef.current = newRoomId;
        setRoomId(newRoomId);
        // useNetworkStore.setState({ roomId: newRoomId });
    }, []);

    // === 연결 처리 (생명주기 관리만 담당) ===
    const handleConnection = useCallback((conn: DataConnection) => {
        connectionsRef.current.set(conn.peer, conn);
        setConnectedPeers(prev => [...prev, conn.peer]);
        setConnectionState('connected');

        const onOpen = () => {
            sendNameTagTo(conn);
            // 호스트는 신규 클라이언트에게 현재 게임 상태 전송
            if (roleRef.current === 'host') sendInitialSyncTo(conn);
        };

        if (conn.open) {
            onOpen();
        } else {
            conn.once('open', onOpen);
        }

        conn.on('data', (data) => handleMessage(data, conn.peer));

        conn.on('close', () => {
            console.log('[PeerJS] 연결 종료:', conn.peer);
            connectionsRef.current.delete(conn.peer);
            setConnectedPeers(prev => prev.filter(id => id !== conn.peer));
            removeRemotePlayer(conn.peer);
            useNameTagStore.getState().removeNameTag(conn.peer);
            useRemoteSnowballStore.getState().removeSnowball(conn.peer);

            // 클라이언트: 호스트가 끊어진 경우 마이그레이션 시도
            if (roleRef.current === 'client' && conn.peer === hostPeerIdRef.current) {
                const currentRoomId = roomIdRef.current;
                const myPeerId = peerIdRef.current;
                console.log('[Room] 호스트 연결 끊어짐. 마이그레이션 시도...', currentRoomId);
                roomService.checkAndPromote(currentRoomId, conn.peer, myPeerId)
                    .then(promoted => {
                        if (promoted) {
                            console.log('[Room] 호스트로 승격됨');
                            updateRole('host');
                            hostPeerIdRef.current = myPeerId;
                        }
                    })
                    .catch(console.error);
            }

            if (connectionsRef.current.size === 0) {
                setConnectionState('disconnected');
            }
        });

        conn.on('error', (err: unknown) => {
            console.error('[PeerJS] 연결 에러:', conn.peer, err);
        });
    }, [connectionsRef, handleMessage, sendNameTagTo, sendInitialSyncTo, removeRemotePlayer, updateRole]);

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
            // 클라이언트 모드: 알 수 없는 피어의 incoming 연결 거부
            if (roleRef.current === 'client' && conn.peer !== hostPeerIdRef.current) {
                console.warn('[PeerJS] 클라이언트 모드 - 비호스트 연결 거부:', conn.peer);
                conn.once('open', () => conn.close());
                return;
            }
            console.log('[PeerJS] 들어오는 연결:', conn.peer);
            handleConnection(conn);
        });

        peer.on('error', (err: unknown) => {
            console.error('[PeerJS] 에러:', err);
        });

        const handleBeforeUnload = () => {
            const currentRoomId = roomIdRef.current;
            const myPeerId = peerIdRef.current;
            if (currentRoomId && myPeerId) {
                roomService.leaveRoom(currentRoomId, myPeerId);
            }
            connectionsRef.current.forEach(conn => conn.close());
            peer.destroy();
        };

        window.addEventListener('beforeunload', handleBeforeUnload);

        return () => {
            window.removeEventListener('beforeunload', handleBeforeUnload);
            connectionsRef.current.forEach(conn => conn.close());
            connectionsRef.current.clear();
            peer.destroy();
            unsubscribeRoomRef.current?.();
        };
    }, []);

    // === 직접 연결 (기존 방식 / 방 시스템과 독립적으로 동작) ===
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
        conn.on('error', (err: unknown) => {
            console.error('[PeerJS] 연결 에러:', err);
            setConnectionState(connectionsRef.current.size > 0 ? 'connected' : 'disconnected');
        });
    }, [connectionsRef, handleConnection]);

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

    // === 방 만들기 (Host가 됨) ===
    const createRoom = useCallback(async (roomName: string): Promise<string> => {
        const myPeerId = peerIdRef.current;
        if (!myPeerId) throw new Error('Peer가 아직 초기화되지 않았습니다');

        const newRoomId = await roomService.createRoom(roomName, myPeerId);
        updateRole('host');
        updateRoomId(newRoomId);
        hostPeerIdRef.current = myPeerId;

        // 방 변경 감지 (다른 클라이언트로부터의 비정상적 호스트 변경 대비)
        unsubscribeRoomRef.current?.();
        unsubscribeRoomRef.current = roomService.listenToRoomChanges(newRoomId, (newHostPeerId) => {
            if (newHostPeerId !== peerIdRef.current) {
                console.warn('[Room] 예상치 못한 호스트 변경:', newHostPeerId);
            }
        });

        console.log('[Room] 방 생성 완료:', newRoomId);
        return newRoomId;
    }, [updateRole, updateRoomId]);

    // === 방 참가 (Client가 됨) ===
    const joinRoom = useCallback(async (targetRoomId: string): Promise<void> => {
        const myPeerId = peerIdRef.current;
        if (!myPeerId) throw new Error('Peer가 아직 초기화되지 않았습니다');

        const hostPeerId = await roomService.joinRoom(targetRoomId, myPeerId);
        updateRole('client');
        updateRoomId(targetRoomId);
        hostPeerIdRef.current = hostPeerId;

        // 호스트 변경 감지 → 자동 재연결 (호스트 마이그레이션)
        unsubscribeRoomRef.current?.();
        unsubscribeRoomRef.current = roomService.listenToRoomChanges(targetRoomId, (newHostPeerId) => {
            console.log('[Room] 호스트 변경 감지:', newHostPeerId);
            if (newHostPeerId === peerIdRef.current) {
                // listenToRoomChanges가 checkAndPromote보다 늦게 올 수도 있으므로 이미 host면 무시
                if (roleRef.current !== 'host') {
                    updateRole('host');
                    hostPeerIdRef.current = peerIdRef.current;
                    console.log('[Room] 호스트 승격 확인 (리스너)');
                }
            } else {
                // 다른 클라이언트가 새 호스트 → 재연결
                hostPeerIdRef.current = newHostPeerId;
                connectTo(newHostPeerId);
            }
        });

        connectTo(hostPeerId);
        console.log('[Room] 방 참가 완료:', targetRoomId, '호스트:', hostPeerId);
    }, [updateRole, updateRoomId, connectTo]);

    // === 방 나가기 ===
    const leaveRoom = useCallback(async (): Promise<void> => {
        const currentRoomId = roomIdRef.current;
        const myPeerId = peerIdRef.current;
        if (!currentRoomId || !myPeerId) return;

        // 상태를 먼저 초기화해서 conn.on('close') 핸들러의 마이그레이션 로직이 동작하지 않도록 방지
        unsubscribeRoomRef.current?.();
        unsubscribeRoomRef.current = null;
        updateRole('solo');
        updateRoomId('');
        hostPeerIdRef.current = '';

        await roomService.leaveRoom(currentRoomId, myPeerId);

        connectionsRef.current.forEach(conn => conn.close());
        connectionsRef.current.clear();
        setConnectedPeers([]);
        setConnectionState('disconnected');
        console.log('[Room] 방 나감:', currentRoomId);
    }, [updateRole, updateRoomId, connectionsRef]);

    // === 전역 스토어에 액션 등록 ===
    useEffect(() => {
        useNetworkStore.setState({ syncTransform, syncChat, syncNameTag, syncSnowball, flushWorldState });
        if (peerId) useNetworkStore.setState({ peerId });
    }, [syncTransform, syncChat, syncNameTag, syncSnowball, flushWorldState, peerId]);

    return {
        peerId,
        role,
        roomId,
        connectTo,
        disconnectFrom,
        connectionState,
        connectedPeers,
        syncTransform,
        syncSnowball,
        syncChat,
        syncNameTag,
        createRoom,
        joinRoom,
        leaveRoom,
    };
};
