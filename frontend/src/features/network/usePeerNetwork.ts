import { useEffect, useRef, useState, useCallback } from 'react';
import Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import { create } from 'zustand';
import { pendingPeerRemovals } from '@/features/network/networkEventQueue';
import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';
import { updatePeerId } from '@/features/accounts/user/services/userService';
import { useGamePhaseStore } from '@/scenes/stores/useGamePhaseStore';
import { usePlayerNetworkActions } from '@/features/player/hooks/usePlayerNetworkActions';
import { roomService } from './services/RoomService';
import type { ChatMessage } from '@/features/social/chat/types';
import type { SnowballSyncPayload, NetworkRole } from './types';
import { clearRemoteNetworkState } from './clearRemoteNetworkState';

type SyncTransformFn = (
    position: { x: number; y: number; z: number },
    quaternion: { x: number; y: number; z: number; w: number },
) => void;
type SyncChatFn = (message: ChatMessage) => void;
type SyncNameTagFn = (displayName: string) => void;
type SyncSnowballFn = (payload: SnowballSyncPayload) => void;
type FlushWorldStateFn = () => void;

// Canvas ?덊뙉?쇰줈 怨듭쑀?섎뒗 ?꾩뿭 ?ㅽ넗??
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

const clearNetworkStoreSyncActions = () => {
    useNetworkStore.setState({
        syncTransform: null,
        syncChat: null,
        syncNameTag: null,
        syncSnowball: null,
        flushWorldState: null,
    });
};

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
    const hostPeerIdRef = useRef<string>('');         // ?대씪?댁뼵?멸? ?곌껐???몄뒪?몄쓽 PeerID
    const unsubscribeRoomRef = useRef<(() => void) | null>(null);
    const silentlyClosingConnectionsRef = useRef<Set<DataConnection>>(new Set());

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

    const registerNetworkStoreSyncActions = useCallback(() => {
        useNetworkStore.setState({ syncTransform, syncChat, syncNameTag, syncSnowball, flushWorldState });
    }, [syncTransform, syncChat, syncNameTag, syncSnowball, flushWorldState]);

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

    const closeLocalConnections = useCallback(() => {
        connectionsRef.current.forEach(conn => {
            silentlyClosingConnectionsRef.current.add(conn);
            conn.close();
        });
        connectionsRef.current.clear();
        setConnectedPeers([]);
        setConnectionState('disconnected');
        clearRemoteNetworkState();
    }, [connectionsRef]);

    // === ?곌껐 泥섎━ (?앸챸二쇨린 愿由щ쭔 ?대떦) ===
    const handleConnection = useCallback((conn: DataConnection) => {
        if (conn.peer === peerIdRef.current) {
            conn.once('open', () => conn.close());
            return;
        }
        const existingConnection = connectionsRef.current.get(conn.peer);
        if (existingConnection && existingConnection !== conn) {
            silentlyClosingConnectionsRef.current.add(existingConnection);
            existingConnection.close();
        }
        connectionsRef.current.set(conn.peer, conn);
        setConnectedPeers(prev => prev.includes(conn.peer) ? prev : [...prev, conn.peer]);
        setConnectionState('connected');

        const onOpen = () => {
            if (silentlyClosingConnectionsRef.current.has(conn)) return;
            sendNameTagTo(conn);
            // ?몄뒪?몃뒗 ?좉퇋 ?대씪?댁뼵?몄뿉寃??꾩옱 寃뚯엫 ?곹깭 ?꾩넚
            if (roleRef.current === 'host') sendInitialSyncTo(conn);
        };

        if (conn.open) {
            onOpen();
        } else {
            conn.once('open', onOpen);
        }

        conn.on('data', (data) => {
            if (silentlyClosingConnectionsRef.current.has(conn)) return;
            handleMessage(data, conn.peer);
        });

        conn.on('close', () => {
            console.log('[PeerJS] ?곌껐 醫낅즺:', conn.peer);
            connectionsRef.current.delete(conn.peer);
            setConnectedPeers(prev => prev.filter(id => id !== conn.peer));

            if (silentlyClosingConnectionsRef.current.delete(conn)) {
                if (connectionsRef.current.size === 0) {
                    setConnectionState('disconnected');
                }
                return;
            }

            // Rapier panic 諛⑹?: 吏곸젒 Zustand ?낅뜲?댄듃 ????먯뿉 ?곸옱
            // NetworkEventDrainer.useFrame(priority 1)??physics step ?댄썑 ?뚮퉬
            pendingPeerRemovals.add(conn.peer);

            // ?대씪?댁뼵?? ?몄뒪?멸? ?딆뼱吏?寃쎌슦 留덉씠洹몃젅?댁뀡 ?쒕룄
            if (roleRef.current === 'client' && conn.peer === hostPeerIdRef.current) {
                const currentRoomId = roomIdRef.current;
                const myPeerId = peerIdRef.current;
                console.log('[Room] ?몄뒪???곌껐 ?딆뼱吏? 留덉씠洹몃젅?댁뀡 ?쒕룄...', currentRoomId);
                roomService.checkAndPromote(currentRoomId, conn.peer, myPeerId)
                    .then(promoted => {
                        if (promoted) {
                            console.log('[Room] 호스트로 승격');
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
    }, [connectionsRef, handleMessage, sendNameTagTo, sendInitialSyncTo, updateRole]);

    // === PeerJS 珥덇린??===
    useEffect(() => {
        const peer = new Peer();
        peerRef.current = peer;

        peer.on('open', (id: string) => {
            console.log('[PeerJS] ??Peer ID:', id);
            setPeerId(id);
            peerIdRef.current = id;

            // ?꾩뿭 ?ㅽ넗?댁뿉 peerId ???(寃뚯뒪??濡쒓렇???좎? 紐⑤몢)
            useNetworkStore.setState({ peerId: id });

            // 寃뚯뒪?몄씤 寃쎌슦 guestId?먮룄 ?숆린??
            const { isGuest, guestInfo } = useGamePhaseStore.getState();
            if (isGuest && guestInfo) {
                useGamePhaseStore.setState({ guestInfo: { ...guestInfo, guestId: id } });
            }

            // 濡쒓렇???좎???寃쎌슦 Firebase?먮룄 ???
            const uid = useAuthStore.getState().user?.uid;
            if (uid) updatePeerId(uid, id).catch(console.error);
        });

        peer.on('connection', (conn: DataConnection) => {
            // ?대씪?댁뼵??紐⑤뱶: ?????녿뒗 ?쇱뼱??incoming ?곌껐 嫄곕?
            if (roleRef.current === 'client' && conn.peer !== hostPeerIdRef.current) {
                console.warn('[PeerJS] ?대씪?댁뼵??紐⑤뱶 - 鍮꾪샇?ㅽ듃 ?곌껐 嫄곕?:', conn.peer);
                conn.once('open', () => conn.close());
                return;
            }
            const currentRoomId = roomIdRef.current;
            if (roleRef.current === 'host' && currentRoomId) {
                void roomService.getRoom(currentRoomId)
                    .then((session) => {
                        if (!session.members.includes(conn.peer)) {
                            console.warn('[PeerJS] 현재 세션 멤버가 아닌 연결 거절:', conn.peer, currentRoomId);
                            conn.once('open', () => conn.close());
                            if (conn.open) conn.close();
                            return;
                        }
                        console.log('[PeerJS] ?ㅼ뼱?ㅻ뒗 ?곌껐:', conn.peer);
                        handleConnection(conn);
                    })
                    .catch((error) => {
                        console.warn('[PeerJS] 세션 확인 실패로 incoming 연결 거절:', conn.peer, error);
                        conn.once('open', () => conn.close());
                        if (conn.open) conn.close();
                    });
                return;
            }
            console.log('[PeerJS] ?ㅼ뼱?ㅻ뒗 ?곌껐:', conn.peer);
            handleConnection(conn);
        });

        peer.on('error', (err: unknown) => {
            console.error('[PeerJS] ?먮윭:', err);
        });

        const handleBeforeUnload = () => {
            const currentRoomId = roomIdRef.current;
            const myPeerId = peerIdRef.current;
            if (currentRoomId && myPeerId) {
                roomService.leaveRoom(currentRoomId, myPeerId, true);
            }
            connectionsRef.current.forEach(conn => {
                silentlyClosingConnectionsRef.current.add(conn);
                conn.close();
            });
            peer.destroy();
        };

        window.addEventListener('beforeunload', handleBeforeUnload);

        return () => {
            window.removeEventListener('beforeunload', handleBeforeUnload);
            connectionsRef.current.forEach(conn => {
                silentlyClosingConnectionsRef.current.add(conn);
                conn.close();
            });
            connectionsRef.current.clear();
            peer.destroy();
            unsubscribeRoomRef.current?.();
            useNetworkStore.setState({
                peerId: '',
            });
            clearNetworkStoreSyncActions();
            clearRemoteNetworkState();
        };
    }, [handleConnection]);

    useEffect(() => {
        if (!roomId || !peerId) return;

        void roomService.heartbeatRoom(roomId, peerId).catch(console.error);
        const intervalId = window.setInterval(() => {
            void roomService.heartbeatRoom(roomId, peerId).catch(console.error);
        }, 15_000);

        return () => window.clearInterval(intervalId);
    }, [roomId, peerId]);

    // === 吏곸젒 ?곌껐 (湲곗〈 諛⑹떇 / 諛??쒖뒪?쒓낵 ?낅┰?곸쑝濡??숈옉) ===
    const connectTo = useCallback(async (targetId: string) => {
        const peer = peerRef.current;
        if (!peer) return;
        registerNetworkStoreSyncActions();
        if (connectionsRef.current.has(targetId)) {
            console.log('[PeerJS] ?대? ?곌껐?섏뼱 ?덉뒿?덈떎:', targetId);
            return;
        }
        setConnectionState('connecting');
        console.log('[PeerJS] ?곌껐 ?쒕룄:', targetId);
        if (peer.disconnected) {
            peer.reconnect();
            await new Promise<void>((resolve, reject) => {
                const timeout = window.setTimeout(() => reject(new Error('Peer reconnect timeout')), 8000);
                peer.once('open', () => {
                    window.clearTimeout(timeout);
                    resolve();
                });
                peer.once('error', (err: unknown) => {
                    window.clearTimeout(timeout);
                    reject(err);
                });
            });
        }

        if (!peer.open) {
            await new Promise<void>((resolve, reject) => {
                const timeout = window.setTimeout(() => reject(new Error('Peer open timeout')), 8000);
                peer.once('open', () => {
                    window.clearTimeout(timeout);
                    resolve();
                });
                peer.once('error', (err: unknown) => {
                    window.clearTimeout(timeout);
                    reject(err);
                });
            });
        }

        const conn = peer.connect(targetId);
        handleConnection(conn);

        await new Promise<void>((resolve, reject) => {
            const timeout = window.setTimeout(() => {
                conn.close();
                setConnectionState(connectionsRef.current.size > 0 ? 'connected' : 'disconnected');
                reject(new Error(`Peer ?곌껐 ?쒓컙??珥덇낵?섏뿀?듬땲?? ${targetId}`));
            }, 10000);

            const cleanup = () => {
                window.clearTimeout(timeout);
                conn.off('open', onOpen);
                conn.off('error', onError);
                conn.off('close', onClose);
                peer.off('error', onError);
            };
            const onOpen = () => {
                cleanup();
                resolve();
            };
            const onError = (err: unknown) => {
                cleanup();
                setConnectionState(connectionsRef.current.size > 0 ? 'connected' : 'disconnected');
                reject(err instanceof Error ? err : new Error(String(err)));
            };
            const onClose = () => {
                cleanup();
                setConnectionState(connectionsRef.current.size > 0 ? 'connected' : 'disconnected');
                reject(new Error(`Peer ?곌껐???대━湲??꾩뿉 醫낅즺?섏뿀?듬땲?? ${targetId}`));
            };

            conn.once('open', onOpen);
            conn.once('error', onError);
            conn.once('close', onClose);
            peer.once('error', onError);
        });
        console.log('[PeerJS] 연결 성공:', targetId);
    }, [connectionsRef, handleConnection, registerNetworkStoreSyncActions]);

    const disconnectFrom = useCallback((targetId: string) => {
        const conn = connectionsRef.current.get(targetId);
        if (conn) {
            silentlyClosingConnectionsRef.current.add(conn);
            conn.close();
            connectionsRef.current.delete(targetId);
            setConnectedPeers(prev => prev.filter(id => id !== targetId));
            pendingPeerRemovals.add(targetId);
            if (connectionsRef.current.size === 0) {
                setConnectionState('disconnected');
            }
        }
    }, [connectionsRef]);

    const disconnectAll = useCallback(async (): Promise<void> => {
        const currentRoomId = roomIdRef.current;
        const myPeerId = peerIdRef.current;

        unsubscribeRoomRef.current?.();
        unsubscribeRoomRef.current = null;
        updateRole('solo');
        updateRoomId('');
        hostPeerIdRef.current = '';

        clearNetworkStoreSyncActions();
        closeLocalConnections();

        if (currentRoomId && myPeerId) {
            await roomService.leaveRoom(currentRoomId, myPeerId).catch(console.error);
        }
    }, [closeLocalConnections, updateRole, updateRoomId]);

    // === 諛?留뚮뱾湲?(Host媛 ?? ===
    const createRoom = useCallback(async (
        roomName: string,
        options?: { autoMatch?: boolean; inviteOnly?: boolean; invitePassword?: string },
    ): Promise<string> => {
        const myPeerId = peerIdRef.current;
        if (!myPeerId) throw new Error('Peer가 아직 초기화되지 않았습니다');
        registerNetworkStoreSyncActions();
        const currentRoomId = roomIdRef.current;
        if (currentRoomId) {
            await roomService.leaveRoom(currentRoomId, myPeerId).catch(console.error);
        }
        unsubscribeRoomRef.current?.();
        unsubscribeRoomRef.current = null;
        closeLocalConnections();

        const newRoomId = await roomService.createRoom(roomName, myPeerId, options);
        updateRole('host');
        updateRoomId(newRoomId);
        hostPeerIdRef.current = myPeerId;

        // 諛?蹂寃?媛먯? (?ㅻⅨ ?대씪?댁뼵?몃줈遺?곗쓽 鍮꾩젙?곸쟻 ?몄뒪??蹂寃??鍮?
        unsubscribeRoomRef.current = roomService.listenToRoomChanges(newRoomId, (newHostPeerId) => {
            if (newHostPeerId !== peerIdRef.current) {
                console.warn('[Room] ?덉긽移?紐삵븳 ?몄뒪??蹂寃?', newHostPeerId);
            }
        });

        console.log('[Room] 諛??앹꽦 ?꾨즺:', newRoomId);
        return newRoomId;
    }, [closeLocalConnections, updateRole, updateRoomId, registerNetworkStoreSyncActions]);

    // === 諛?李멸? (Client媛 ?? ===
    const joinRoom = useCallback(async (targetRoomId: string, invitePassword?: string): Promise<void> => {
        const myPeerId = peerIdRef.current;
        if (!myPeerId) throw new Error('Peer가 아직 초기화되지 않았습니다');
        if (targetRoomId === roomIdRef.current) {
            throw new Error('이미 참가 중인 세션입니다.');
        }
        registerNetworkStoreSyncActions();
        const previousRoomId = roomIdRef.current;
        if (previousRoomId) {
            await roomService.leaveRoom(previousRoomId, myPeerId).catch(console.error);
        }
        unsubscribeRoomRef.current?.();
        unsubscribeRoomRef.current = null;
        closeLocalConnections();

        const hostPeerId = await roomService.joinRoom(targetRoomId, myPeerId, invitePassword);

        try {
            await connectTo(hostPeerId);
        } catch (error) {
            await roomService.leaveRoom(targetRoomId, myPeerId).catch(console.error);
            updateRole('solo');
            updateRoomId('');
            hostPeerIdRef.current = '';
            throw error;
        }

        updateRole('client');
        updateRoomId(targetRoomId);
        hostPeerIdRef.current = hostPeerId;

        // ?몄뒪??蹂寃?媛먯? ???먮룞 ?ъ뿰寃?(?몄뒪??留덉씠洹몃젅?댁뀡)
        unsubscribeRoomRef.current = roomService.listenToRoomChanges(targetRoomId, (newHostPeerId) => {
            console.log('[Room] ?몄뒪??蹂寃?媛먯?:', newHostPeerId);
            if (newHostPeerId === peerIdRef.current) {
                // listenToRoomChanges媛 checkAndPromote蹂대떎 ??쾶 ???섎룄 ?덉쑝誘濡??대? host硫?臾댁떆
                if (roleRef.current !== 'host') {
                    updateRole('host');
                    hostPeerIdRef.current = peerIdRef.current;
                    console.log('[Room] ?몄뒪???밴꺽 ?뺤씤 (由ъ뒪??');
                }
            } else {
                // ?ㅻⅨ ?대씪?댁뼵?멸? ???몄뒪?????ъ뿰寃?
                hostPeerIdRef.current = newHostPeerId;
                void connectTo(newHostPeerId).catch(console.error);
            }
        });

        console.log('[Room] 諛?李멸? ?꾨즺:', targetRoomId, '?몄뒪??', hostPeerId);
    }, [closeLocalConnections, updateRole, updateRoomId, connectTo, registerNetworkStoreSyncActions]);

    const autoJoinRoom = useCallback(async (): Promise<string> => {
        const myPeerId = peerIdRef.current;
        if (!myPeerId) throw new Error('Peer가 아직 초기화되지 않았습니다');
        if (roomIdRef.current) return roomIdRef.current;
        if (roleRef.current !== 'solo') return roomIdRef.current;

        const sessions = await roomService.listRooms();
        const joinableSessions = sessions.filter((session) => (
            session.autoMatch &&
            !session.inviteOnly &&
            session.hostPeerId !== myPeerId &&
            !session.members.includes(myPeerId) &&
            session.members.length < session.maxPlayers
        ));

        for (const session of joinableSessions) {
            try {
                await joinRoom(session.sessionId);
                return session.sessionId;
            } catch (error) {
                console.warn('[Room] 자동 세션 참가 실패, 다음 세션을 시도합니다:', session.sessionId, error);
            }
        }

        return createRoom('자동 세션', { autoMatch: true });
    }, [createRoom, joinRoom]);

    // === 諛??섍?湲?===
    const leaveRoom = useCallback(async (): Promise<void> => {
        const currentRoomId = roomIdRef.current;
        const myPeerId = peerIdRef.current;
        if (!currentRoomId || !myPeerId) return;

        // ?곹깭瑜?癒쇱? 珥덇린?뷀빐??conn.on('close') ?몃뱾?ъ쓽 留덉씠洹몃젅?댁뀡 濡쒖쭅???숈옉?섏? ?딅룄濡?諛⑹?
        unsubscribeRoomRef.current?.();
        unsubscribeRoomRef.current = null;
        updateRole('solo');
        updateRoomId('');
        hostPeerIdRef.current = '';

        await roomService.leaveRoom(currentRoomId, myPeerId);

        clearNetworkStoreSyncActions();
        closeLocalConnections();
        console.log('[Room] 諛??섍컧:', currentRoomId);
    }, [closeLocalConnections, updateRole, updateRoomId]);

    // === ?꾩뿭 ?ㅽ넗?댁뿉 ?≪뀡 ?깅줉 ===
    useEffect(() => {
        registerNetworkStoreSyncActions();
        if (peerId) useNetworkStore.setState({ peerId });
    }, [registerNetworkStoreSyncActions, peerId]);

    return {
        peerId,
        role,
        roomId,
        connectTo,
        disconnectFrom,
        disconnectAll,
        connectionState,
        connectedPeers,
        syncTransform,
        syncSnowball,
        syncChat,
        syncNameTag,
        createRoom,
        joinRoom,
        autoJoinRoom,
        leaveRoom,
    };
};

