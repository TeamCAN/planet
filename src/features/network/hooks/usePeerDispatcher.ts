import { useRef, useCallback } from 'react';
import type { DataConnection } from 'peerjs';
import type { NetworkMessage } from '@/features/network/types';

/**
 * 저수준 네트워크 디스패처
 * - PeerJS DataConnection 맵 소유
 * - broadcast / sendTo 원시 전송 함수 제공
 * - usePeerNetwork가 연결 생명주기를 관리하고,
 *   usePlayerNetworkActions 등 상위 훅이 이를 사용
 */
export const usePeerDispatcher = () => {
    const connectionsRef = useRef<Map<string, DataConnection>>(new Map());

    const broadcast = useCallback((msg: NetworkMessage) => {
        connectionsRef.current.forEach((conn, id) => {
            try {
                conn.send(msg);
            } catch (err) {
                console.error('[Dispatcher] broadcast 에러:', id, err);
            }
        });
    }, []);

    const sendTo = useCallback((peerId: string, msg: NetworkMessage) => {
        const conn = connectionsRef.current.get(peerId);
        if (!conn) return;
        try {
            conn.send(msg);
        } catch (err) {
            console.error('[Dispatcher] sendTo 에러:', peerId, err);
        }
    }, []);

    return { connectionsRef, broadcast, sendTo };
};
