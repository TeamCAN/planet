import { useEffect, useRef, useState, useCallback } from 'react';
import Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import { usePlayerStore } from '@/features/player/stores/usePlayerStore';

// 네트워크로 전송되는 Transform 데이터 구조
// 플레이어의 위치(position)와 회전(rotation) 정보를 담음
export interface NetworkTransform {
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number }; // Quaternion 형식
}

// 네트워크 메시지 타입 정의
// 추후 다양한 메시지 타입 추가 가능 ('chat', 'action' 등)
interface NetworkMessage {
    type: 'transform' | 'playerJoin' | 'playerLeave';
    data: NetworkTransform;
    senderId?: string; // 메시지를 보낸 플레이어 ID
}

// 네트워크 업데이트 빈도 제어를 위한 상수
// 20Hz = 초당 20번 업데이트 (50ms마다 1번)
const NETWORK_UPDATE_RATE = 20; // Hz
const NETWORK_UPDATE_INTERVAL = 1000 / NETWORK_UPDATE_RATE; // ms

export const usePeerNetwork = () => {
    // === 상태 관리 ===
    const [peerId, setPeerId] = useState<string>(''); // 내 Peer ID
    const [connectionState, setConnectionState] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
    const [connectedPeers, setConnectedPeers] = useState<string[]>([]); // 연결된 모든 피어 ID 목록

    // === Ref로 관리되는 값들 (리렌더링 방지) ===
    const peerRef = useRef<Peer | null>(null); // PeerJS 인스턴스
    const connectionsRef = useRef<Map<string, DataConnection>>(new Map()); // 여러 연결을 Map으로 관리
    const lastSendTimeRef = useRef<number>(0); // 마지막 전송 시간 (throttling용)

    // Zustand 스토어의 액션 가져오기
    const { updateRemotePlayer, removeRemotePlayer } = usePlayerStore();

    // === PeerJS 초기화 ===
    useEffect(() => {
        // Peer 인스턴스 생성 (서버는 PeerJS의 무료 클라우드 서버 사용)
        const peer = new Peer();
        peerRef.current = peer;

        // Peer 연결이 완료되면 내 ID를 받아옴
        peer.on('open', (id: string) => {
            console.log('[PeerJS] 내 Peer ID:', id);
            setPeerId(id);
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

        // 데이터 수신 이벤트
        conn.on('data', (data: unknown) => {
            const msg = data as NetworkMessage;

            // Transform 메시지인 경우 해당 플레이어 위치 업데이트
            if (msg.type === 'transform') {
                // Zustand 스토어에 원격 플레이어 정보 저장
                updateRemotePlayer(conn.peer, msg.data);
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
    };
};
