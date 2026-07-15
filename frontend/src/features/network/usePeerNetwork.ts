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
type BroadcastPlayerLeaveFn = () => void;

// Global store shared outside of Canvas
export const useNetworkStore = create<{
    peerId: string;
    role: NetworkRole;
    spawnRequestId: number;
    syncTransform: SyncTransformFn | null;
    syncChat: SyncChatFn | null;
    syncNameTag: SyncNameTagFn | null;
    syncSnowball: SyncSnowballFn | null;
    flushWorldState: FlushWorldStateFn | null;
    broadcastPlayerLeave: BroadcastPlayerLeaveFn | null;
    disconnectAll: (() => Promise<void>) | null;
}>(() => ({
    peerId: '',
    role: 'solo',
    spawnRequestId: 0,
    syncTransform: null,
    syncChat: null,
    syncNameTag: null,
    syncSnowball: null,
    flushWorldState: null,
    broadcastPlayerLeave: null,
    disconnectAll: null,
}));

const clearNetworkStoreSyncActions = () => {
    useNetworkStore.setState({
        syncTransform: null,
        syncChat: null,
        syncNameTag: null,
        syncSnowball: null,
        flushWorldState: null,
        broadcastPlayerLeave: null,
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
    const hostPeerIdRef = useRef<string>('');         // PeerID of the host this client is connected to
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
        broadcastPlayerLeave,
    } = usePlayerNetworkActions(peerIdRef, roleRef);

    const registerNetworkStoreSyncActions = useCallback(() => {
        useNetworkStore.setState({ syncTransform, syncChat, syncNameTag, syncSnowball, flushWorldState, broadcastPlayerLeave });
    }, [syncTransform, syncChat, syncNameTag, syncSnowball, flushWorldState, broadcastPlayerLeave]);

    const updateRole = useCallback((newRole: NetworkRole) => {
        roleRef.current = newRole;
        setRole(newRole);
        useNetworkStore.setState({ role: newRole });
    }, []);

    const updateRoomId = useCallback((newRoomId: string) => {
        roomIdRef.current = newRoomId;
        setRoomId(newRoomId);
        // useNetworkStore.setState({ roomId: newRoomId });
    }, []);

    // === Connection handling (lifecycle management only) ===
    const handleConnection = useCallback((conn: DataConnection) => {
        connectionsRef.current.set(conn.peer, conn);
        setConnectedPeers(prev => [...prev, conn.peer]);
        setConnectionState('connected');

        const onOpen = () => {
            if (silentlyClosingConnectionsRef.current.has(conn)) return;
            sendNameTagTo(conn);
            // Host sends current game state to a newly connected client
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
            console.log('[PeerJS] Connection closed:', conn.peer);
            connectionsRef.current.delete(conn.peer);
            setConnectedPeers(prev => prev.filter(id => id !== conn.peer));

            if (silentlyClosingConnectionsRef.current.delete(conn)) {
                if (connectionsRef.current.size === 0) {
                    setConnectionState('disconnected');
                }
                return;
            }

            // Avoid Rapier panic: queue instead of updating Zustand directly at this point
            // Processed after the physics step in NetworkEventDrainer.useFrame (priority 1)
            pendingPeerRemovals.add(conn.peer);

            // Client: attempt migration if the host disconnected
            if (roleRef.current === 'client' && conn.peer === hostPeerIdRef.current) {
                const currentRoomId = roomIdRef.current;
                const myPeerId = peerIdRef.current;
                console.log('[Room] Host disconnected, attempting migration...', currentRoomId);
                roomService.checkAndPromote(currentRoomId, conn.peer, myPeerId)
                    .then(promoted => {
                        if (promoted) {
                            console.log('[Room] Promoted to host');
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
            console.error('[PeerJS] Connection error:', conn.peer, err);
        });
    }, [connectionsRef, handleMessage, sendNameTagTo, sendInitialSyncTo, updateRole]);

    // === PeerJS initialization ===
    useEffect(() => {
        const peer = new Peer();
        peerRef.current = peer;

        peer.on('open', (id: string) => {
            console.log('[PeerJS] My Peer ID:', id);
            setPeerId(id);
            peerIdRef.current = id;

            // Save peerId to the global store (for both guest and logged-in users)
            useNetworkStore.setState({ peerId: id });

            // Also sync guestId when the user is a guest
            const { isGuest, guestInfo } = useGamePhaseStore.getState();
            if (isGuest && guestInfo) {
                useGamePhaseStore.setState({ guestInfo: { ...guestInfo, guestId: id } });
            }

            // Also save to Firebase when logged in
            const uid = useAuthStore.getState().user?.uid;
            if (uid) updatePeerId(uid, id).catch(console.error);
        });

        peer.on('connection', (conn: DataConnection) => {
            // Client mode: reject unknown incoming connections
            if (roleRef.current === 'client' && conn.peer !== hostPeerIdRef.current) {
                console.warn('[PeerJS] Client mode - rejecting non-host connection:', conn.peer);
                conn.once('open', () => conn.close());
                return;
            }
            console.log('[PeerJS] Incoming connection:', conn.peer);
            handleConnection(conn);
        });

        peer.on('error', (err: unknown) => {
            console.error('[PeerJS] Error:', err);
        });

        const handleBeforeUnload = () => {
            const currentRoomId = roomIdRef.current;
            const myPeerId = peerIdRef.current;
            if (currentRoomId && myPeerId) {
                roomService.leaveRoom(currentRoomId, myPeerId);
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
                disconnectAll: null,
            });
            clearNetworkStoreSyncActions();
            clearRemoteNetworkState();
        };
    }, []);

    // === Direct connection (legacy path / works independently of the room system) ===
    const connectTo = useCallback(async (targetId: string, options: { requestSpawn?: boolean } = { requestSpawn: true }) => {
        const peer = peerRef.current;
        if (!peer) return;
        registerNetworkStoreSyncActions();
        if (connectionsRef.current.has(targetId)) {
            console.log('[PeerJS] Already connected:', targetId);
            return;
        }
        setConnectionState('connecting');
        console.log('[PeerJS] Attempting connection:', targetId);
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
                reject(new Error(`Peer connection timed out: ${targetId}`));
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
                reject(new Error(`Peer connection closed before opening: ${targetId}`));
            };

            conn.once('open', onOpen);
            conn.once('error', onError);
            conn.once('close', onClose);
            peer.once('error', onError);
        });
        console.log('[PeerJS] Connection succeeded:', targetId);
        if (options.requestSpawn) {
            useNetworkStore.setState(state => ({ spawnRequestId: state.spawnRequestId + 1 }));
        }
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
        connectionsRef.current.forEach(conn => {
            silentlyClosingConnectionsRef.current.add(conn);
            conn.close();
        });
        connectionsRef.current.clear();
        setConnectedPeers([]);
        setConnectionState('disconnected');
        clearRemoteNetworkState();

        if (currentRoomId && myPeerId) {
            await roomService.leaveRoom(currentRoomId, myPeerId).catch(console.error);
        }
    }, [connectionsRef, updateRole, updateRoomId]);

    // === Create room (become host) ===
    const createRoom = useCallback(async (roomName: string): Promise<string> => {
        const myPeerId = peerIdRef.current;
        if (!myPeerId) throw new Error('Peer is not initialized yet');
        registerNetworkStoreSyncActions();

        const newRoomId = await roomService.createRoom(roomName, myPeerId);
        updateRole('host');
        updateRoomId(newRoomId);
        hostPeerIdRef.current = myPeerId;

        // Watch for room changes (guard against an unexpected host change from another client)
        unsubscribeRoomRef.current?.();
        unsubscribeRoomRef.current = roomService.listenToRoomChanges(newRoomId, (newHostPeerId) => {
            if (newHostPeerId !== peerIdRef.current) {
                console.warn('[Room] Unexpected host change:', newHostPeerId);
            }
        });

        console.log('[Room] Room created:', newRoomId);
        return newRoomId;
    }, [updateRole, updateRoomId, registerNetworkStoreSyncActions]);

    // === Join room (become client) ===
    const joinRoom = useCallback(async (targetRoomId: string): Promise<void> => {
        const myPeerId = peerIdRef.current;
        if (!myPeerId) throw new Error('Peer is not initialized yet');
        registerNetworkStoreSyncActions();

        const hostPeerId = await roomService.joinRoom(targetRoomId, myPeerId);

        try {
            await connectTo(hostPeerId, { requestSpawn: false });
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

        // Auto-reconnect on detecting a host change (host migration)
        unsubscribeRoomRef.current?.();
        unsubscribeRoomRef.current = roomService.listenToRoomChanges(targetRoomId, (newHostPeerId) => {
            console.log('[Room] Host change detected:', newHostPeerId);
            if (newHostPeerId === peerIdRef.current) {
                // listenToRoomChanges can arrive later than checkAndPromote, so ignore if already host
                if (roleRef.current !== 'host') {
                    updateRole('host');
                    hostPeerIdRef.current = peerIdRef.current;
                    console.log('[Room] Host promotion confirmed (listener)');
                }
            } else {
                // Another client became the new host, reconnect to it
                hostPeerIdRef.current = newHostPeerId;
                void connectTo(newHostPeerId).catch(console.error);
            }
        });

        console.log('[Room] Joined room:', targetRoomId, 'host:', hostPeerId);
    }, [updateRole, updateRoomId, connectTo, registerNetworkStoreSyncActions]);

    // === Leave room ===
    const leaveRoom = useCallback(async (): Promise<void> => {
        const currentRoomId = roomIdRef.current;
        const myPeerId = peerIdRef.current;
        if (!currentRoomId || !myPeerId) return;

        // Reset state first so the migration logic in conn.on('close') handlers does not run
        unsubscribeRoomRef.current?.();
        unsubscribeRoomRef.current = null;
        updateRole('solo');
        updateRoomId('');
        hostPeerIdRef.current = '';

        await roomService.leaveRoom(currentRoomId, myPeerId);

        clearNetworkStoreSyncActions();
        connectionsRef.current.forEach(conn => {
            silentlyClosingConnectionsRef.current.add(conn);
            conn.close();
        });
        connectionsRef.current.clear();
        setConnectedPeers([]);
        setConnectionState('disconnected');
        clearRemoteNetworkState();
        console.log('[Room] Left room:', currentRoomId);
    }, [updateRole, updateRoomId, connectionsRef]);

    // === Register actions on the global store ===
    useEffect(() => {
        registerNetworkStoreSyncActions();
        useNetworkStore.setState({ disconnectAll });
        if (peerId) useNetworkStore.setState({ peerId });
    }, [disconnectAll, registerNetworkStoreSyncActions, peerId]);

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
        leaveRoom,
    };
};
