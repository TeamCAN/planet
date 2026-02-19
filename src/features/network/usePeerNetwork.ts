import { useEffect, useRef, useState, useCallback } from 'react';
import Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import { create } from 'zustand';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import { useChatStore } from '@/features/social/chat/stores/useChatStore';
import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';
import { updatePeerId } from '@/features/accounts/user/services/userService';
import type { NetworkMessage } from '@/features/network/types';
import type { ChatMessage } from '@/features/social/chat/types';
import { NETWORK_UPDATE_INTERVAL } from '@/features/network/constants';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import type { NameTagSyncPayload } from '@/features/nameTag/types';

// sendTransform, sendChat, sendNameTagSync 함수를 Canvas 안팎으로 전달하기 위한 스토어
type SendTransformFn = (
    position: { x: number; y: number; z: number },
    quaternion: { x: number; y: number; z: number; w: number }
) => void;

type SendChatFn = (message: ChatMessage) => void;
type SendNameTagSyncFn = (displayName: string) => void;

export const useNetworkStore = create<{
    sendTransform: SendTransformFn | null;
    sendChat: SendChatFn | null;
    sendNameTagSync: SendNameTagSyncFn | null;
}>(() => ({
    sendTransform: null,
    sendChat: null,
    sendNameTagSync: null,
}));

export const usePeerNetwork = () => {
    // === 상태 관리 ===
    const [peerId, setPeerId] = useState<string>(''); // 내 Peer ID
    const [connectionState, setConnectionState] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
    const [connectedPeers, setConnectedPeers] = useState<string[]>([]); // 연결된 모든 피어 ID 목록

    // === Ref로 관리되는 값들 (리렌더링 방지) ===
    const peerRef = useRef<Peer | null>(null); // PeerJS 인스턴스
    const peerIdRef = useRef<string>(''); // 콜백에서 안전하게 접근하기 위한 내 Peer ID 미러
    const connectionsRef = useRef<Map<string, DataConnection>>(new Map()); // 여러 연결을 Map으로 관리
    const lastSendTimeRef = useRef<number>(0); // 마지막 전송 시간 (throttling용)

    // Zustand 스토어의 액션 가져오기
    const { updateRemotePlayer, removeRemotePlayer } = useRemotePlayerStore();

    // === PeerJS 초기화 ===
    useEffect(() => {
        // Peer 인스턴스 생성 (서버는 PeerJS의 무료 클라우드 서버 사용)
        const peer = new Peer();
        peerRef.current = peer;

        // Peer 연결이 완료되면 내 ID를 받아옴
        peer.on('open', (id: string) => {
            console.log('[PeerJS] 내 Peer ID:', id);
            setPeerId(id);
            peerIdRef.current = id;
            const uid = useAuthStore.getState().user?.uid;
            if (uid) updatePeerId(uid, id).catch(console.error);
        });

        // 다른 피어가 나에게 연결을 시도할 때
        peer.on('connection', (conn: DataConnection) => {
            console.log('[PeerJS] 들어오는 연결:', conn.peer);
            handleConnection(conn);
        });

        // 에러 처리
        peer.on('error', (err: any) => {
            console.error('[PeerJS] 에러:', err);
        });

        // 컴포넌트 언마운트 시 정리
        return () => {
            // 모든 연결 종료
            connectionsRef.current.forEach(conn => conn.close());
            connectionsRef.current.clear();
            peer.destroy();
        };
    }, []);

    // === 연결 처리 함수 ===
    const handleConnection = useCallback((conn: DataConnection) => {
        // 연결을 Map에 저장 (여러 피어 동시 관리)
        connectionsRef.current.set(conn.peer, conn);

        // 연결된 피어 목록 업데이트
        setConnectedPeers(prev => [...prev, conn.peer]);
        setConnectionState('connected');

        // 새 피어에게 내 이름표를 즉시 전송 (연결 확립 후)
        const sendMyNameTag = () => {
            const { localName } = useNameTagStore.getState();
            if (!peerIdRef.current) return;
            const payload: NameTagSyncPayload = {
                peerId: peerIdRef.current,
                displayName: localName,
                updatedAt: Date.now(),
            };
            try { conn.send({ type: 'nameTagSync', data: payload }); } catch (_) { /* ignore */ }
        };
        if (conn.open) {
            sendMyNameTag();
        } else {
            conn.once('open', sendMyNameTag);
        }

        // 데이터 수신 이벤트
        conn.on('data', (data: unknown) => {
            const msg = data as NetworkMessage;

            if (msg.type === 'transform') {
                updateRemotePlayer(conn.peer, msg.data);
            } else if (msg.type === 'chat') {
                useChatStore.getState().addMessage(msg.data as ChatMessage);
            } else if (msg.type === 'nameTagSync') {
                useNameTagStore.getState().applySync(msg.data);
            }
        });

        // 연결 종료 이벤트
        conn.on('close', () => {
            console.log('[PeerJS] 연결 종료:', conn.peer);

            // Map에서 연결 제거
            connectionsRef.current.delete(conn.peer);

            // 연결된 피어 목록에서 제거
            setConnectedPeers(prev => prev.filter(id => id !== conn.peer));

            // Zustand 스토어에서 해당 플레이어 제거
            removeRemotePlayer(conn.peer);
            useNameTagStore.getState().removeNameTag(conn.peer);

            // 모든 연결이 끊어진 경우
            if (connectionsRef.current.size === 0) {
                setConnectionState('disconnected');
            }
        });

        // 연결 에러 처리
        conn.on('error', (err: any) => {
            console.error('[PeerJS] 연결 에러:', conn.peer, err);
        });
    }, [updateRemotePlayer, removeRemotePlayer]);

    // === 다른 피어에 연결하기 ===
    const connectTo = useCallback((targetId: string) => {
        if (!peerRef.current) {
            console.error('[PeerJS] Peer 인스턴스가 없습니다');
            return;
        }

        // 이미 연결되어 있는지 확인
        if (connectionsRef.current.has(targetId)) {
            console.log('[PeerJS] 이미 연결되어 있습니다:', targetId);
            return;
        }

        setConnectionState('connecting');
        console.log('[PeerJS] 연결 시도:', targetId);

        // 새 연결 생성
        const conn = peerRef.current.connect(targetId);

        // 연결 성공 시
        conn.on('open', () => {
            console.log('[PeerJS] 연결 성공:', targetId);
            handleConnection(conn);
        });

        // 연결 실패 시
        conn.on('error', (err: any) => {
            console.error('[PeerJS] 연결 에러:', err);
            setConnectionState(connectionsRef.current.size > 0 ? 'connected' : 'disconnected');
        });
    }, [handleConnection]);

    // === Transform 데이터 전송 (Throttled) ===
    const sendTransform = useCallback((
        position: { x: number, y: number, z: number },
        quaternion: { x: number, y: number, z: number, w: number }
    ) => {
        // 연결된 피어가 없으면 전송 안 함
        if (connectionsRef.current.size === 0) return;

        // Throttling: 마지막 전송 이후 충분한 시간이 지났는지 확인
        const now = Date.now();
        if (now - lastSendTimeRef.current < NETWORK_UPDATE_INTERVAL) {
            return; // 너무 빨리 전송하려고 하면 무시
        }

        // 마지막 전송 시간 업데이트
        lastSendTimeRef.current = now;

        // 전송할 메시지 생성
        const msg: NetworkMessage = {
            type: 'transform',
            data: {
                position: { x: position.x, y: position.y, z: position.z },
                rotation: { x: quaternion.x, y: quaternion.y, z: quaternion.z, w: quaternion.w },
            },
        };

        // 연결된 모든 피어에게 브로드캐스트
        connectionsRef.current.forEach((conn, peerId) => {
            try {
                conn.send(msg);
            } catch (err) {
                console.error('[PeerJS] 전송 에러:', peerId, err);
            }
        });
    }, []);

    // === 이름표 동기화 브로드캐스트 ===
    const sendNameTagSync = useCallback((displayName: string) => {
        if (connectionsRef.current.size === 0 || !peerIdRef.current) return;
        const payload: NameTagSyncPayload = {
            peerId: peerIdRef.current,
            displayName,
            updatedAt: Date.now(),
        };
        const msg: NetworkMessage = { type: 'nameTagSync', data: payload };
        connectionsRef.current.forEach((conn, id) => {
            try { conn.send(msg); } catch (err) { console.error('[PeerJS] nameTag 전송 에러:', id, err); }
        });
    }, []);

    // === 채팅 메시지 전송 ===
    const sendChat = useCallback((message: ChatMessage) => {
        if (connectionsRef.current.size === 0) return;

        const msg: NetworkMessage = {
            type: 'chat',
            data: message,
        };

        if (message.channel === 'whisper' && message.targetId) {
            const conn = connectionsRef.current.get(message.targetId);
            if (conn) {
                try { conn.send(msg); } catch (err) { console.error('[PeerJS] 귓속말 전송 에러:', err); }
            }
        } else {
            connectionsRef.current.forEach((conn, peerId) => {
                try { conn.send(msg); } catch (err) { console.error('[PeerJS] 채팅 전송 에러:', peerId, err); }
            });
        }
    }, []);

    // sendTransform, sendChat, sendNameTagSync를 전역 스토어에 자동 등록
    useEffect(() => {
        useNetworkStore.setState({ sendTransform, sendChat, sendNameTagSync });
    }, [sendTransform, sendChat, sendNameTagSync]);

    // === 특정 피어와의 연결 끊기 ===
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
    }, []);

    // === 반환값 ===
    return {
        peerId,              // 내 Peer ID
        connectTo,           // 다른 피어에 연결하는 함수
        disconnectFrom,      // 연결 끊는 함수
        connectionState,     // 연결 상태
        connectedPeers,      // 연결된 모든 피어 ID 배열
        sendTransform,       // Transform 데이터 전송 함수 (throttled)
        sendChat,            // 채팅 메시지 전송 함수
        sendNameTagSync,     // 이름표 동기화 브로드캐스트 함수
    };
};
