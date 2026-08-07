import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import * as THREE from 'three';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/db/firebase/config';
import { createSocketClient } from '../client/socketClient';
import { socketEvents } from '../client/socketEvents';
import { roomService } from '../services/RoomService';
import { useNetworkStore } from '../stores/useNetworkStore';
import { clearRemoteNetworkState } from '../clearRemoteNetworkState';
import { pendingPeerRemovals } from '../networkEventQueue';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import { useRemoteSnowballStore } from '@/features/snowball/stores/useRemoteSnowballStore';
import { useChatStore } from '@/features/social/chat/stores/useChatStore';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { SnowDepthField, useSnowImpactHillStore } from '@/features/planet/snow';
import type { InitialSyncPayload, NetworkMessage, NetworkTransform, SnowImpactHillSyncPayload, SnowTrailSyncPayload, WorldStateData } from '../types';
import type { ChatMessage } from '@/features/social/chat/types';

const applyTransform = (id: string, transform: NetworkTransform) => useRemotePlayerStore.getState().updateRemotePlayer(id, transform);
const applyHill = (payload: SnowImpactHillSyncPayload) => useSnowImpactHillStore.getState().addHill(
  new THREE.Vector3(payload.position.x, payload.position.y, payload.position.z), payload.radius, payload.id,
);
const applyTrail = (payload: SnowTrailSyncPayload) => {
  const from = new THREE.Vector3(payload.from.x, payload.from.y, payload.from.z);
  const to = new THREE.Vector3(payload.to.x, payload.to.y, payload.to.z);
  SnowDepthField.update(to); SnowDepthField.stampTrail(from, to, payload.radius);
};

export const useServerNetwork = () => {
  const socketRef = useRef<Socket | null>(null);
  const roomIdRef = useRef('');
  const [playerId, setPlayerId] = useState(() => auth.currentUser?.uid ?? '');

  useEffect(() => onAuthStateChanged(auth, (user) => setPlayerId(user?.uid ?? '')), []);
  const [roomId, setRoomId] = useState('');
  const [connectionState, setConnectionState] = useState<'disconnected'|'connecting'|'connected'>('disconnected');
  const [connectedPlayers, setConnectedPlayers] = useState<string[]>([]);

  const emitMessage = useCallback((message: NetworkMessage) => socketRef.current?.connected && socketRef.current.emit(socketEvents.networkMessage, message), []);
  const handleMessage = useCallback((message: NetworkMessage) => {
    const mine = auth.currentUser?.uid;
    if (!message?.senderId || message.senderId === mine) return;
    if (message.type === 'transform') applyTransform(message.senderId, message.data);
    else if (message.type === 'snowballSync') useRemoteSnowballStore.getState().updateSnowball(message.data);
    else if (message.type === 'snowImpactHill') applyHill(message.data);
    else if (message.type === 'snowTrail') applyTrail(message.data);
    else if (message.type === 'chat') useChatStore.getState().addMessage(message.data);
    else if (message.type === 'nameTagSync') useNameTagStore.getState().applySync({ ...message.data, peerId: message.senderId });
    else if (message.type === 'playerLeave') pendingPeerRemovals.add(message.senderId);
  }, []);
  const handleInitial = useCallback((payload: InitialSyncPayload) => {
    const mine = auth.currentUser?.uid;
    Object.entries(payload.players ?? {}).forEach(([id, value]) => id !== mine && applyTransform(id, value));
    Object.values(payload.snowballs ?? {}).forEach(value => value.ownerPeerId !== mine && useRemoteSnowballStore.getState().updateSnowball(value));
    Object.values(payload.nameTags ?? {}).forEach(value => useNameTagStore.getState().applySync(value));
    payload.snowImpactHills?.forEach(applyHill);
  }, []);
  const handleWorld = useCallback((payload: WorldStateData) => {
    const mine = auth.currentUser?.uid;
    Object.entries(payload.transforms ?? {}).forEach(([id, value]) => id !== mine && applyTransform(id, value));
    Object.values(payload.snowballs ?? {}).forEach(value => value.ownerPeerId !== mine && useRemoteSnowballStore.getState().updateSnowball(value));
  }, []);

  useEffect(() => {
    // Firebase auth restores asynchronously; wait until it resolves (playerId set via the
    // onAuthStateChanged listener above) instead of racing it, since this effect never retries.
    if (!playerId) return;
    let disposed = false;
    void createSocketClient().then(socket => {
      if (disposed) { socket.close(); return; }
      socketRef.current = socket; setConnectionState('connecting');
      socket.on('connect', () => { setConnectionState('connected'); const current = roomIdRef.current; if (current) socket.emit(socketEvents.joinSession, { sessionId: current }); });
      socket.on('disconnect', () => setConnectionState('disconnected'));
      socket.on(socketEvents.initialSync, handleInitial);
      socket.on(socketEvents.worldState, handleWorld);
      socket.on(socketEvents.networkMessage, handleMessage);
      socket.on(socketEvents.playerLeave, ({ playerId: leftId }) => {
        pendingPeerRemovals.add(leftId);
        setConnectedPlayers(current => current.filter(id => id !== leftId));
      });
      socket.connect();
    }).catch(error => { console.error('[Socket.IO] 연결 실패', error); setConnectionState('disconnected'); });
    return () => { disposed = true; socketRef.current?.close(); socketRef.current = null; clearRemoteNetworkState(); };
  }, [handleInitial, handleMessage, handleWorld, playerId]);

  const joinSocketRoom = useCallback((targetRoomId: string) => new Promise<void>((resolve, reject) => {
    const socket = socketRef.current;
    if (!socket?.connected) { reject(new Error('실시간 서버에 연결되지 않았습니다.')); return; }
    const timer = window.setTimeout(() => { cleanup(); reject(new Error('실시간 세션 참가 시간이 초과되었습니다.')); }, 8000);
    const joined = (payload: {sessionId:string}) => { if (payload.sessionId !== targetRoomId) return; cleanup(); resolve(); };
    const failed = (payload: {message:string}) => { cleanup(); reject(new Error(payload.message)); };
    const cleanup = () => { window.clearTimeout(timer); socket.off(socketEvents.joinedSession, joined); socket.off(socketEvents.sessionError, failed); };
    socket.on(socketEvents.joinedSession, joined); socket.on(socketEvents.sessionError, failed);
    socket.emit(socketEvents.joinSession, { sessionId: targetRoomId });
  }), []);

  const activateRoom = useCallback(async (targetRoomId: string) => {
    try {
      await joinSocketRoom(targetRoomId); roomIdRef.current = targetRoomId; setRoomId(targetRoomId);
      const localName = useNameTagStore.getState().localName;
      const uid = auth.currentUser?.uid;
      if (uid && localName) emitMessage({ type: 'nameTagSync', data: { peerId: uid, displayName: localName, updatedAt: Date.now() } });
      const room = await roomService.getRoom(targetRoomId); setConnectedPlayers(room.members.filter(id => id !== auth.currentUser?.uid));
      useNetworkStore.setState(state => ({ roomId: targetRoomId, role: 'client', spawnRequestId: state.spawnRequestId + 1 }));
    } catch (error) { await roomService.leaveRoom(targetRoomId).catch(() => undefined); throw error; }
  }, [emitMessage, joinSocketRoom]);
  const createRoom = useCallback(async (name: string, options?: {autoMatch?:boolean;inviteOnly?:boolean;invitePassword?:string}) => {
    const id = await roomService.createRoom(name, options); await activateRoom(id); return id;
  }, [activateRoom]);
  const joinRoom = useCallback(async (id: string, password?: string) => { await roomService.joinRoom(id, password); await activateRoom(id); }, [activateRoom]);
  const leaveRoom = useCallback(async () => {
    const id = roomIdRef.current; if (!id) return;
    socketRef.current?.emit(socketEvents.leaveSession, {}); roomIdRef.current = ''; setRoomId(''); setConnectedPlayers([]);
    useNetworkStore.setState({ roomId: '', role: 'solo' }); clearRemoteNetworkState(); await roomService.leaveRoom(id);
  }, []);
  const disconnectAll = leaveRoom;
  // 기본으로 열려 있는 자동매칭 방 개수의 최소치. 이보다 적으면 새 방을 파서 채운다.
  const MIN_AUTO_ROOMS = 3;

  const autoJoinRoom = useCallback(async () => {
    const me = auth.currentUser?.uid;
    const rooms = await roomService.listRooms();
    const autoRooms = rooms.filter(r => r.autoMatch && !r.inviteOnly && !r.members.includes(me ?? ''));

    // 열려 있는 자동매칭 방이 최소치보다 적으면 새로 만들어 채운다.
    if (autoRooms.length < MIN_AUTO_ROOMS) {
      return createRoom('자동 세션', { autoMatch: true });
    }

    // 참가 가능한(자리 남은) 방 중 빈 자리가 가장 많은 곳으로 분산 배치한다.
    const joinable = autoRooms.filter(r => r.members.length < r.maxPlayers);
    if (joinable.length === 0) {
      return createRoom('자동 세션', { autoMatch: true });
    }

    const best = joinable.reduce((a, b) =>
      (b.maxPlayers - b.members.length) > (a.maxPlayers - a.members.length) ? b : a);
    await joinRoom(best.sessionId);
    return best.sessionId;
  }, [createRoom, joinRoom]);

  useEffect(() => {
    const uid = auth.currentUser?.uid ?? '';
    const syncTransform = (position: {x:number;y:number;z:number}, rotation: {x:number;y:number;z:number;w:number}) => emitMessage({ type: 'transform', data: { position: {...position}, rotation: {...rotation} } });
    const syncNameTag = (displayName: string) => uid && emitMessage({ type: 'nameTagSync', data: { peerId: uid, displayName, updatedAt: Date.now() } });
    useNetworkStore.setState({ playerId: uid, role: roomId ? 'client' : 'solo', connectionState, syncTransform,
      syncChat: (data: ChatMessage) => emitMessage({type:'chat', data}), syncNameTag,
      syncSnowball: data => emitMessage({type:'snowballSync', data}), syncSnowImpactHill: data => emitMessage({type:'snowImpactHill', data}),
      syncSnowTrail: data => emitMessage({type:'snowTrail', data}), broadcastPlayerLeave: () => emitMessage({type:'playerLeave', data:null}), disconnectAll });
  }, [connectionState, disconnectAll, emitMessage, roomId]);

  useEffect(() => { if (!roomId || !playerId) return; const heartbeat = () => void roomService.heartbeatRoom(roomId).catch(console.error); heartbeat(); const id = window.setInterval(heartbeat, 15000); return () => clearInterval(id); }, [playerId, roomId]);
  return { playerId, roomId, role: roomId ? 'client' as const : 'solo' as const, connectionState,
    connectedPlayers, connectedPeers: connectedPlayers, createRoom, joinRoom, leaveRoom, disconnectAll, autoJoinRoom };
};
