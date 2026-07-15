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

    // 열려있는 모든 연결에 메시지를 전송한다
    const broadcast = useCallback((msg: NetworkMessage) => {
        connectionsRef.current.forEach((conn, id) => {
            if (!conn.open) return;
            try {
                conn.send(msg);
            } catch (err) {
                console.error('[Dispatcher] broadcast 에러:', id, err);
            }
        });
    }, []);

    // 특정 피어 한 명에게만 메시지를 전송한다
    const sendTo = useCallback((peerId: string, msg: NetworkMessage) => {
        const conn = connectionsRef.current.get(peerId);
        if (!conn?.open) return;
        try {
            conn.send(msg);
        } catch (err) {
            console.error('[Dispatcher] sendTo 에러:', peerId, err);
        }
    }, []);

    // 특정 피어를 제외한 모든 피어에게 전송 (호스트 릴레이용)
    const broadcastExcept = useCallback((excludePeerId: string, msg: NetworkMessage) => {
        connectionsRef.current.forEach((conn, id) => {
            if (id === excludePeerId || !conn.open) return;
            try {
                conn.send(msg);
            } catch (err) {
                console.error('[Dispatcher] broadcastExcept 에러:', id, err);
            }
        });
    }, []);

    return { connectionsRef, broadcast, sendTo, broadcastExcept };
};
