import { SESSION_ENTRY_TIMEOUT_MS, SessionEntryError } from '../sessionEntryError';
import { acceptsSessionEntry, sessionPlanet } from '../sessionPlanet';
import { useCharacterAppearanceStore } from '@/features/player/stores/useCharacterAppearanceStore';
import { SessionEventGate, type SessionEnvelope, type HitscanResult } from "../combatProtocol";
import { ActivityConnection, ACTIVITY_PROTOCOL_VERSION, ACTIVITY_MAX_RTT_MS } from '../activityConnection';
import { sendNetworkMessage } from '../sendNetworkMessage';
import { pendingHitscanResults } from "../networkEventQueue";
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { Socket } from 'socket.io-client';
import * as THREE from 'three';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/db/firebase/config';
import { createSocketClient } from '../client/socketClient';
import { socketEvents } from '../client/socketEvents';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { resolvePlayerColors } from '@/features/player/playerColor';
import { useNetworkStore } from '../stores/useNetworkStore';
import { clearRemoteNetworkState } from '../clearRemoteNetworkState';
import {
  pendingNameTags,
  pendingPeerRemovals,
  pendingRemoteSnowballs,
  pendingSnowballImpacts,
  pendingRemoteTransforms,
  queueEnemyHitEvent,
  queueEnemyDeathEvent,
  queueEnemyServerState,
  queueGrenadeExplode,
  queueGrenadeThrow,
  queueItemDebugSpawn,
  queueItemPickup,
  queueItemPickupResultEvent,
  queueItemServerState,
  queuePlayerDamage,
  queueWeaponFire,
  queueWorldReplacement,
} from '../networkEventQueue';
import { useChatStore } from '@/features/social/chat/stores/useChatStore';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import {
  createSnowImpactHillData,
  getSnowImpactHillRestoreAreas,
  serializeSnowImpactHill,
  SnowDepthField,
  useSnowImpactHillStore,
} from '@/features/planet/snow';
import { useSnowballStore } from '@/features/snowball/stores/useSnowballStore';
import { useBrokenObstacleStore } from '@/features/planet/objects/stores/useBrokenObstacleStore';
import { snowballSettings } from '@/features/snowball/constants';
import { calcImpactHillDropScore, calcRemoteHitDamage } from '@/features/snowball/utils/calcRemoteHitDamage';
import { stunPlayer } from '@/features/player/playerStun';
import { remoteNetworkSnowballs } from '@/features/player/remotePlayerRegistry';
import { usePlayerDeathStore } from '@/features/player/death/stores/usePlayerDeathStore';
import { useHitCooldownStore } from '@/features/snowball/stores/useHitCooldownStore';
import { useCrackStackStore } from '@/features/snowball/stores/useCrackStackStore';
import {
  calculateSnowballRadius,
  calculateSnowballScoreValue,
  MIN_SNOWBALL_SCORE,
} from '@/features/snowball/score';
import type {
  EnemyDeathServerEvent,
  InitialSyncPayload,
  EnemyHitServerEvent,
  EnemyProjectilesPayload,
  EnemyStatePayload,
  GrenadeExplodePayload,
  GrenadeThrowPayload,
  ItemDebugSpawnPayload,
  ItemPickupPayload,
  ItemPickupRequestPayload,
  ItemPickupResultServerEvent,
  ItemStatePayload,
  NetworkMessage,
  NetworkTransform,
  ObstacleBreakPayload,
  PlayerDamagePayload,
  RoomDocument,
  RoomOptions,
  SnowballSyncPayload,
  SnowballImpactPayload,
  SnowImpactHillCarveRequest,
  SnowImpactHillCarveResult,
  SnowImpactHillCreateRequest,
  SnowImpactHillSyncPayload,
  WeaponFirePayload,
  WeaponHitscanCandidatePayload,
  WorldStateData,
} from '../types';
import type { NameTagSyncPayload } from '@/features/nameTag/types';
import type { ChatMessage } from '@/features/social/chat/types';
import { SnowSyncController, SNOW_ALGORITHM_VERSION, selectSnowChunks, type SnowChunkSnapshot } from '../snowSync';

import { useProgressionStore } from '@/features/progression/useProgressionStore';
import { useSpawnProtectionStore } from '@/features/spawn/stores/useSpawnProtectionStore';
import { receiveEnemyProjectiles } from '@/features/enemy/enemyProjectileFeed';
import { useEnemyBalanceStore, type EnemyBalanceStatePayload } from '@/features/enemy/stores/useEnemyBalanceStore';
import type { ProgressionResult, SkillCast } from '@/features/progression/types';
import { queueSkillEffect } from '@/features/progression/skillEffectQueue';
import { markLoading } from '@/global/utils/loadingMetrics';

const queueTransform = (id: string, transform: NetworkTransform) => { pendingPeerRemovals.delete(id); pendingRemoteTransforms.set(id, transform); };
const queueSnowball = (payload: SnowballSyncPayload) => {
  const score = Math.max(
    MIN_SNOWBALL_SCORE,
    Number.isFinite(payload.totalScore)
      ? payload.totalScore!
      : calculateSnowballScoreValue(payload.radius) + (payload.bonusScore ?? 0),
  );
  const normalized = {
    ...payload,
    bonusScore: undefined,
    totalScore: score,
    radius: calculateSnowballRadius(score),
  };
  pendingRemoteSnowballs.set(payload.ownerPeerId, normalized);
};
const queueNameTag = (payload: NameTagSyncPayload) => pendingNameTags.set(payload.peerId, payload);
const MAX_OBSTACLE_BREAK_IDS = 32;
const receiveObstacleBreak = (payload: ObstacleBreakPayload) => {
  if (!Array.isArray(payload?.ids)) return;
  const ids = payload.ids
    .filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 64)
    .slice(0, MAX_OBSTACLE_BREAK_IDS);
  if (ids.length > 0) useBrokenObstacleStore.getState().breakObstacles(ids);
};
const applyHill = (payload: SnowImpactHillSyncPayload) => useSnowImpactHillStore.getState().applyHill(payload);
const applyHillCarveResult = (payload: SnowImpactHillCarveResult, playerId?: string | null) => {
  payload.hills.forEach(hill => useSnowImpactHillStore.getState().applyHill(hill));
  payload.removedHillIds.forEach(id => useSnowImpactHillStore.getState().removeHill(id));
  if (payload.awardedPeerId === playerId && payload.awardedScore > 0) {
    useSnowballStore.getState().queueScoreReward(payload.awardedScore);
  }
};
const addConnectedPlayer = (setConnectedPlayers: Dispatch<SetStateAction<string[]>>, id: string, mine?: string | null) => {
  if (!id || id === mine) return;
  setConnectedPlayers(current => current.includes(id) ? current : [...current, id]);
};

interface JoinedSessionPayload {
  requestId?: string;
  sessionId: string;
  playerId: string;
  generation: string;
  activityProtocolVersion: number;
  session?: RoomDocument;
  playerColorSlots?: Record<string, number>;
}

const LAST_SESSION_ID_KEY = 'planet:last-session-id';

const forgetSessionId = () => {
  try { window.sessionStorage.removeItem(LAST_SESSION_ID_KEY); }
  catch { /* 세션 저장소를 사용할 수 없는 환경에서는 메모리 상태만 초기화 */ }
};

const getPlanet = () => {
  const scene = useSceneStore.getState();
  return sessionPlanet(scene.currentScene, scene.lastGameScene);
};

export const useServerNetwork = () => {
  const socketRef = useRef<Socket | null>(null);
  const expectedPlanetRef = useRef<string | null>(null);
  const expectedRequestIdRef = useRef<string | null>(null);
  const sessionRequestSequence = useRef(0);
  const cancelSessionRequestRef = useRef<(() => void) | null>(null);
  const selectedPlanet = useSceneStore(state => sessionPlanet(state.currentScene, state.lastGameScene));
  const roomIdRef = useRef('');
  const reconnectSessionRef = useRef('');
  // Keep the world identity across transport failures; the event gate is cleared offline.
  const retainedSessionRef = useRef({ sessionId: '', generation: '' });
  const preserveHeadingOnRecoveryRef = useRef(false);
  const selectedSnowChunksRef = useRef<number[]>([]);
  const snowSyncRef = useRef<SnowSyncController | null>(null);
  const invitePasswordRef = useRef<string | undefined>(undefined);
  const eventGate = useRef(new SessionEventGate());
  const activityConnection = useRef(new ActivityConnection());
  const lastLocalCarveSentAtRef = useRef(0);
  const lastLocalSnowballRef = useRef<SnowballSyncPayload | null>(null);
  const receivedImpactsRef = useRef(new Set<string>());
  const [playerId, setPlayerId] = useState(() => auth.currentUser?.uid ?? '');

  useEffect(() => onAuthStateChanged(auth, (user) => setPlayerId(user?.uid ?? '')), []);
  const [roomId, setRoomId] = useState('');
  const [connectionState, setConnectionState] = useState<'disconnected'|'connecting'|'connected'>('disconnected');
  const [connectedPlayers, setConnectedPlayers] = useState<string[]>([]);
  const [sessions, setSessions] = useState<RoomDocument[]>([]);

  const canSendActivity = useCallback(() => {
    const network = useNetworkStore.getState();
    return Boolean(socketRef.current?.connected && roomIdRef.current && eventGate.current.generation
      && activityConnection.current.token(performance.now())
      && network.initialSyncRoomId === roomIdRef.current && !network.pendingLocalRecovery && !network.pendingKnockback);
  }, []);

  const emitMessage = useCallback((message: NetworkMessage) => {
    const socket = socketRef.current;
    if (!socket?.connected || !roomIdRef.current || !eventGate.current.generation) return false;
    const now = performance.now();
    const network = useNetworkStore.getState();
    return sendNetworkMessage(socket, message, eventGate.current.generation, activityConnection.current,
      network.initialSyncRoomId === roomIdRef.current && !network.pendingLocalRecovery
        && (!network.pendingKnockback || message.type === 'snowballSync' || message.type === 'snowImpactHill'), now);
  }, []);
  const receiveImpact = useCallback((impact: SnowballImpactPayload, senderId: string) => {
    if (!impact || typeof impact.id !== 'string' || !impact.id ||
      impact.targetPeerId !== auth.currentUser?.uid || impact.wasDashing !== true ||
      !impact.hitPosition || !impact.direction ||
      !Object.values(impact.hitPosition).every(Number.isFinite) ||
      !Object.values(impact.direction).every(Number.isFinite) ||
      !Number.isFinite(impact.impactRadius) || impact.impactRadius <= 0 ||
      !Number.isFinite(impact.impactSpeed) || impact.impactSpeed < 0) return;
    const key = `${senderId}:${impact.id}`;
    const received = receivedImpactsRef.current;
    if (received.has(key)) return;
    received.add(key);
    if (received.size > 256) received.delete(received.values().next().value!);
    if (impact.targetPosition && impact.knockbackAckId
      && Object.values(impact.targetPosition).every(Number.isFinite)) {
      useNetworkStore.setState({ pendingKnockback: { position: impact.targetPosition, ackId: impact.knockbackAckId } });
    }
    const scene = useSceneStore.getState().currentScene;
    if (scene !== 'SNOW' && scene !== 'PLANET') return;
    if (usePlayerDeathStore.getState().status === 'dead') return;
    const state = useSnowballStore.getState();
    if (state.invulnerableUntil > Date.now() && !impact.targetPosition) return;
    const reportedAttackerScore = Number.isFinite(impact.attackerScore) && impact.attackerScore! > 0
      ? impact.attackerScore : remoteNetworkSnowballs.get(senderId)?.totalScore;
    const nextScore = Math.max(MIN_SNOWBALL_SCORE,
      state.score - calcRemoteHitDamage(state.score, reportedAttackerScore));
    const actualDamage = state.score - nextScore;
    state.startInvulnerability();
    state.setScore(nextScore);
    stunPlayer(impact.targetPeerId);
    // 점수가 사망 임계까지 깎이면 눈덩이가 사라진 것으로 보고 죽는다. 이후는 익사와 같은
    // 경로다 — 사망 요청 → 서버가 체력 0·스냅샷 제거 → 방 전체에 사망 이벤트.
    // autoRespawn 없이 사망 화면을 유지한다.
    if (nextScore <= MIN_SNOWBALL_SCORE) usePlayerDeathStore.getState().triggerDeath('combat');
    const snapshot = lastLocalSnowballRef.current;
    if (snapshot) emitMessage({ type: 'snowballSync', data: {
      ...snapshot, totalScore: nextScore, radius: calculateSnowballRadius(nextScore),
      isInvulnerable: true, impact: undefined,
    } });
    const generation = eventGate.current.generation;
    window.setTimeout(() => {
      if (eventGate.current.generation !== generation) return;
      const current = useSnowballStore.getState();
      const latest = lastLocalSnowballRef.current;
      if (!latest || current.invulnerableUntil > Date.now()) return;
      emitMessage({ type: 'snowballSync', data: {
        ...latest, totalScore: current.score, radius: calculateSnowballRadius(current.score),
        isInvulnerable: false, impact: undefined,
      } });
    }, snowballSettings.invulnerabilityDuration * 1000 + 20);
    if (actualDamage > 0) {
      const createdAt = Date.now();
      useNetworkStore.getState().requestSnowImpactHillCreate?.({
        id: `${auth.currentUser?.uid || 'local'}:player-hit:${createdAt}:${Math.random().toString(36).slice(2)}`,
        position: impact.hitPosition,
        sourceScore: calcImpactHillDropScore(actualDamage), createdAt,
      });
    }
    pendingSnowballImpacts.push({ ...impact, senderId });
    if (pendingSnowballImpacts.length > 128) pendingSnowballImpacts.shift();
  }, [emitMessage]);
  const handleMessage = useCallback((message: NetworkMessage & SessionEnvelope) => {
    if (!eventGate.current.accept(message)) return;
    const mine = auth.currentUser?.uid;
    if (message.type === 'snowTrailApplied') {
      snowSyncRef.current?.applyTrail(message.data, message.senderId === mine);
      return;
    }
    if (message.type === 'snowTrailRejected') {
      snowSyncRef.current?.reject(message.data.id, message.data.reason);
      return;
    }
    if (message.type === 'snowRestoreApplied') {
      snowSyncRef.current?.applyRestore(message.data);
      return;
    }
    if (message.type === 'snowImpactHillRejected') {
      useSnowImpactHillStore.getState().removeHill(message.data.id);
      return;
    }
    // 서버는 확정한 피격만 방 전체에 돌려준다 — 가격자·피격자·제3자 모두 같은 쿨다운 표를 만든다.
    if (message.type === 'snowballImpact' && message.senderId && message.data?.targetPeerId) {
      useHitCooldownStore.getState().recordConfirmedHit(message.senderId, message.data.targetPeerId);
      useCrackStackStore.getState().recordConfirmedHit(message.data.targetPeerId, message.data.crackStacks);
    }
    if (message.type === 'snowballImpact' && message.senderId === mine) {
      stunPlayer(message.data.targetPeerId);
      return;
    }
    if (!message?.senderId || message.senderId === mine) return;
    addConnectedPlayer(setConnectedPlayers, message.senderId, mine);
    if (message.type === 'transform') queueTransform(message.senderId, message.data);
    else if (message.type === 'snowballSync') {
      queueSnowball(message.data);
    }
    else if (message.type === 'snowballImpact') receiveImpact(message.data, message.senderId);
    else if (message.type === 'obstacleBreak') receiveObstacleBreak(message.data);
    else if (message.type === 'snowImpactHill') applyHill(message.data);
    else if (message.type === 'snowImpactHillCarveResult') applyHillCarveResult(message.data, mine);
    else if (message.type === 'snowImpactHillRemove') useSnowImpactHillStore.getState().removeHill(message.data.id);
    else if (message.type === 'itemPickup') queueItemPickup({ ...message.data, pickedBy: message.senderId });
    else if (message.type === 'itemDebugSpawn') queueItemDebugSpawn(message.data);
    else if (message.type === 'weaponFire') queueWeaponFire(message.data);
    else if (message.type === 'grenadeThrow') queueGrenadeThrow(message.data);
    else if (message.type === 'grenadeExplode') queueGrenadeExplode(message.data);
    else if (message.type === 'chat') useChatStore.getState().addMessage(message.data);
    else if (message.type === 'nameTagSync') queueNameTag({ ...message.data, peerId: message.senderId });
    else if (message.type === 'playerLeave') pendingPeerRemovals.add(message.senderId);
  }, [receiveImpact]);
  const handleInitial = useCallback((payload: InitialSyncPayload & SessionEnvelope) => {
    if (!eventGate.current.accept(payload)) return;
    if (payload.snowAlgorithmVersion !== SNOW_ALGORITHM_VERSION) {
      socketRef.current?.disconnect();
      window.alert('서버와 클라이언트를 함께 업데이트한 후 다시 접속해 주세요.');
      return;
    }
    // Replace world entities without discarding accepted one-shot results or receipt deduplication.
    queueWorldReplacement();
    useNetworkStore.setState({ playerKills: payload.playerKills ?? {} });
    setConnectedPlayers([]);
    useSnowImpactHillStore.getState().clear();
    const mine = auth.currentUser?.uid;
    const inactivePlayers = new Set(payload.inactivePlayerIds ?? []);
    Object.entries(payload.players ?? {}).forEach(([id, value]) => {
      if (id === mine || inactivePlayers.has(id)) return;
      addConnectedPlayer(setConnectedPlayers, id, mine);
      queueTransform(id, value);
    });
    Object.entries(payload.playerHealth ?? {}).forEach(([id, hp]) => {
      if (id !== mine) queuePlayerDamage({ playerId: id, hp, damage: 0,
        healthRevision: payload.healthRevisions?.[id] ?? 0, initialSync: true });
    });
    Object.values(payload.snowballs ?? {}).forEach(value => {
      if (value.ownerPeerId === mine || inactivePlayers.has(value.ownerPeerId)) return;
      addConnectedPlayer(setConnectedPlayers, value.ownerPeerId, mine);
      queueSnowball(value);
    });
    Object.values(payload.nameTags ?? {}).forEach(value => {
      addConnectedPlayer(setConnectedPlayers, value.peerId, mine);
      queueNameTag(value);
    });
    payload.snowImpactHills?.forEach(applyHill);
    Object.values(payload.itemPickups ?? {}).forEach(queueItemPickup);
    if (payload.progression) useProgressionStore.getState().apply({ state: payload.progression, result: 'OK' });
    if (mine) queuePlayerDamage({ damage: 0, hp: payload.playerHealth?.[mine] ?? 100,
      maxHealth: payload.progression?.stats.maxHealth ?? 100, healthRevision: payload.healthRevisions?.[mine] ?? 0, initialSync: true });
    if (payload.enemies) queueEnemyServerState(payload.enemies);
    if (payload.items) queueItemServerState(payload.items);
    useSpawnProtectionStore.getState().clear();
    useSpawnProtectionStore.getState().protect(payload.spawnProtection ?? {});
    if (mine && payload.knockbackAcks?.[mine]) {
      useNetworkStore.setState({ lastKnockbackAckId: payload.knockbackAcks[mine] });
    }
    const localTransform = mine ? payload.players?.[mine] : undefined;
    const recovery = localTransform?.scene === useSceneStore.getState().currentScene
      ? { transform: localTransform, snowball: mine ? payload.snowballs?.[mine] : undefined,
          preserveHeading: preserveHeadingOnRecoveryRef.current } : null;
    preserveHeadingOnRecoveryRef.current = false;
    markLoading('initial-sync');
    useNetworkStore.setState(state => ({
      pendingLocalRecovery: recovery,
      spawnRequestId: recovery ? state.spawnRequestId : state.spawnRequestId + 1,
      initialSyncRoomId: state.roomId,
    }));
  }, []);
  const handleWorld = useCallback((payload: WorldStateData & SessionEnvelope) => {
    if (!eventGate.current.accept(payload)) return;
    if (payload.playerKills) useNetworkStore.setState({ playerKills: payload.playerKills });
    const mine = auth.currentUser?.uid;
    Object.entries(payload.transforms ?? {}).forEach(([id, value]) => {
      if (id === mine) return;
      addConnectedPlayer(setConnectedPlayers, id, mine);
      queueTransform(id, value);
    });
    Object.values(payload.snowballs ?? {}).forEach(value => {
      if (value.ownerPeerId === mine) return;
      addConnectedPlayer(setConnectedPlayers, value.ownerPeerId, mine);
      queueSnowball(value);
    });
    useSpawnProtectionStore.getState().protect(payload.spawnProtection ?? {});
  }, []);

  const handleSessionList = useCallback((payload: { sessions?: RoomDocument[] }) => {
    setSessions(payload.sessions ?? []);
  }, []);

  const handleSessionUpdated = useCallback((payload: { session?: RoomDocument; playerColorSlots?: Record<string, number> }) => {
    if (!payload.session) return;
    const next = payload.session;
    setSessions(current => {
      const without = current.filter(session => session.sessionId !== next.sessionId);
      return [next, ...without].sort((a, b) => b.updatedAt - a.updatedAt);
    });
    if (next.sessionId === roomIdRef.current) {
      const uid = auth.currentUser?.uid;
      setConnectedPlayers(next.members.filter(id => id !== uid));
      if (payload.playerColorSlots) {
        useNetworkStore.setState({ playerColors: resolvePlayerColors(payload.playerColorSlots) });
      }
    }
  }, []);

  useEffect(() => {
    if (!snowSyncRef.current) {
      snowSyncRef.current = new SnowSyncController((ids) => {
        socketRef.current?.emit(socketEvents.snowSubscribe, {
          chunks: selectedSnowChunksRef.current,
          force: ids,
        });
      });
    }
    // Firebase auth restores asynchronously; wait until it resolves (playerId set via the
    // onAuthStateChanged listener above) instead of racing it, since this effect never retries.
    if (!playerId) {
      useNetworkStore.setState({ connectionCheckComplete: true });
      return;
    }
    useNetworkStore.setState({ connectionCheckComplete: false });
    setConnectionState('connecting');
    forgetSessionId();
    let disposed = false;
    const activityTimer = window.setInterval(() => {
      const socket = socketRef.current;
      if (!socket?.connected || !roomIdRef.current) return;
      const now = performance.now();
      const probe = activityConnection.current.probe(now);
      if (!probe) return;
      socket.timeout(ACTIVITY_MAX_RTT_MS).emit(socketEvents.activityProbe, { generation: probe.generation },
        (error: Error | null, reply?: { generation: string; activityLease: string }) => {
          if (disposed || error || !reply) return;
          if (typeof reply.generation === 'string' && typeof reply.activityLease === 'string') {
            activityConnection.current.accept(probe, reply.generation, reply.activityLease, performance.now());
          }
        });
    }, 100);
    const snowSubscriptionTimer = window.setInterval(() => {
      snowSyncRef.current?.auditPending();
      const socket = socketRef.current;
      if (!socket?.connected || !roomIdRef.current) return;
      const selected = useSceneStore.getState().currentScene === 'PLANET'
        ? selectSnowChunks(usePlayerStatsStore.getState().position)
        : [];
      if (selected.join(',') === selectedSnowChunksRef.current.join(',')) return;
      selectedSnowChunksRef.current = selected;
      snowSyncRef.current?.setSelected(selected);
      socket.emit(socketEvents.snowSubscribe, { chunks: selected });
    }, 500);
    const gate = eventGate.current;
    void createSocketClient().then(socket => {
      if (disposed) { socket.close(); return; }
      socketRef.current = socket; setConnectionState('connecting');
      socket.on('connect', () => {
        markLoading('socket-connected');
        useNetworkStore.setState({ connectionCheckComplete: true });
        setConnectionState('connected');
        const current = roomIdRef.current;
        reconnectSessionRef.current = current;
        if (current) socket.emit(socketEvents.joinSession, { sessionId: current, invitePassword: invitePasswordRef.current, planet: expectedPlanetRef.current });
      });
      socket.on('disconnect', (reason) => {
        cancelSessionRequestRef.current?.();
        console.warn('[Socket.IO] 연결 해제', { reason, sessionId: roomIdRef.current });
        activityConnection.current.clear(); eventGate.current.clear();
        // Stop activity until the authoritative snapshot arrives, preserving accepted state.
        useNetworkStore.setState({ initialSyncRoomId: '', pendingLocalRecovery: null, pendingKnockback: null, lastKnockbackAckId: '', connectionCheckComplete: true });
        setConnectionState('disconnected');
      });
      socket.on('connect_error', () => {
        markLoading('socket-unavailable');
        useNetworkStore.setState({ connectionCheckComplete: true });
        setConnectionState('disconnected');
      });
      socket.on(socketEvents.joinedSession, (joined: JoinedSessionPayload) => {
        reconnectSessionRef.current = '';
        if (!socket.connected || !acceptsSessionEntry(joined, expectedPlanetRef.current,
          expectedRequestIdRef.current, roomIdRef.current)) return;
        markLoading('session-joined');
        if (!joined.generation || joined.activityProtocolVersion !== ACTIVITY_PROTOCOL_VERSION) {
          socket.disconnect();
          window.alert('서버와 클라이언트를 함께 업데이트한 후 다시 접속해 주세요.');
          return;
        }
        const retained = retainedSessionRef.current;
        const resuming = roomIdRef.current === joined.sessionId
          && retained.sessionId === joined.sessionId && retained.generation === joined.generation;
        preserveHeadingOnRecoveryRef.current = resuming;
        if (!resuming) {
          clearRemoteNetworkState();
          useSnowballStore.getState().resetLocalSnowball();
          receivedImpactsRef.current.clear();
          lastLocalSnowballRef.current = null;
        }
        retainedSessionRef.current = { sessionId: joined.sessionId, generation: joined.generation };
        SnowDepthField.resetWorld();
        snowSyncRef.current?.reset();
        selectedSnowChunksRef.current = [];
        roomIdRef.current = joined.sessionId;
        eventGate.current.join(joined.sessionId, joined.generation);
        activityConnection.current.begin(joined.generation, performance.now());
        setRoomId(joined.sessionId);
        const members = joined.session?.members ?? [];
        setConnectedPlayers(members.filter(id => id !== playerId));
        useNetworkStore.setState({ roomId: joined.sessionId, roomPlanet: joined.session!.planet, initialSyncRoomId: '', pendingLocalRecovery: null, pendingKnockback: null, lastKnockbackAckId: '', playerColors: resolvePlayerColors(joined.playerColorSlots ?? {}) });
      });
      socket.on(socketEvents.hitscanResult, (payload: HitscanResult & SessionEnvelope) => {
        if (!eventGate.current.accept(payload)) return;
        pendingHitscanResults.push(payload);
        if (pendingHitscanResults.length > 128) pendingHitscanResults.shift();
      });
      socket.on(socketEvents.sessionError, (payload: { code: string; message: string }) => {
        if (payload.code === 'SESSION_NOT_FOUND' && reconnectSessionRef.current
          && reconnectSessionRef.current === roomIdRef.current) {
          // A server restart can remove the old room. Release its local ID so
          // NetworkManager can run the normal auto-match flow again.
          reconnectSessionRef.current = '';
          roomIdRef.current = '';
          invitePasswordRef.current = undefined;
          forgetSessionId();
          eventGate.current.clear();
          clearRemoteNetworkState();
          SnowDepthField.resetWorld();
          snowSyncRef.current?.reset();
          selectedSnowChunksRef.current = [];
          setRoomId('');
          setConnectedPlayers([]);
          useNetworkStore.setState({ roomId: '', roomPlanet: '', initialSyncRoomId: '', playerColors: {} });
        }
        if (payload.code === 'PROTOCOL_MISMATCH') {
          console.error(payload.message); socket.disconnect();
          window.alert('클라이언트를 업데이트한 후 다시 접속해 주세요.');
        }
      });
      socket.on(socketEvents.initialSync, handleInitial);
      socket.on(socketEvents.worldState, handleWorld);
      socket.on(socketEvents.enemyState, (payload: EnemyStatePayload & SessionEnvelope) => { if (eventGate.current.accept(payload)) queueEnemyServerState(payload.enemies); });
      socket.on(socketEvents.enemyHit, (payload: EnemyHitServerEvent & SessionEnvelope) => { if (eventGate.current.accept(payload)) queueEnemyHitEvent(payload); });
      socket.on(socketEvents.enemyDeath, (payload: EnemyDeathServerEvent & SessionEnvelope) => { if (eventGate.current.accept(payload)) queueEnemyDeathEvent(payload); });
      socket.on(socketEvents.enemyProjectiles, (payload: EnemyProjectilesPayload & SessionEnvelope) => { if (eventGate.current.accept(payload)) receiveEnemyProjectiles(payload); });
      // Server-wide, not per session: no envelope gate.
      socket.on(socketEvents.balanceState, (payload: EnemyBalanceStatePayload) => useEnemyBalanceStore.getState().receive(payload));
      socket.on(socketEvents.itemState, (payload: ItemStatePayload & SessionEnvelope) => { if (eventGate.current.accept(payload)) queueItemServerState(payload.items); });
      socket.on(socketEvents.itemPickupResult, (payload: ItemPickupResultServerEvent & SessionEnvelope) => { if (eventGate.current.accept(payload)) queueItemPickupResultEvent(payload); });
      socket.on(socketEvents.playerDamage, (payload: PlayerDamagePayload & SessionEnvelope) => { if (eventGate.current.accept(payload)) queuePlayerDamage(payload); });
      socket.on(socketEvents.progressionState, (payload: ProgressionResult & SessionEnvelope) => {
        if (eventGate.current.accept(payload)) useProgressionStore.getState().apply(payload);
      });
      socket.on(socketEvents.skillCast, (payload: SkillCast & SessionEnvelope) => {
        if (eventGate.current.accept(payload) && useSceneStore.getState().currentScene === 'EMBER_PLANET') queueSkillEffect(payload);
      });
      socket.on(socketEvents.networkMessage, handleMessage);
      socket.on(socketEvents.snowSnapshot, (payload: SnowChunkSnapshot & SessionEnvelope) => {
        if (!eventGate.current.accept(payload)) return;
        void snowSyncRef.current?.applySnapshot(payload).catch(error =>
          console.error('[Snow] snapshot failed', error));
      });
      socket.on(socketEvents.snowDeltaBatch, (
        payload: { messages: NetworkMessage[] } & SessionEnvelope,
      ) => {
        if (!eventGate.current.accept(payload)) return;
        for (const message of payload.messages) {
          if (message.type === 'snowTrailApplied') {
            snowSyncRef.current?.applyTrail(message.data, message.senderId === auth.currentUser?.uid);
          } else if (message.type === 'snowRestoreApplied') {
            snowSyncRef.current?.applyRestore(message.data);
          }
        }
      });
      socket.on(socketEvents.listSessions, handleSessionList);
      socket.on(socketEvents.sessionsUpdated, handleSessionList);
      socket.on(socketEvents.sessionUpdated, handleSessionUpdated);
      socket.on(socketEvents.playerLeave, (payload: { playerId: string; inactive?: boolean } & SessionEnvelope) => {
        if (!eventGate.current.accept(payload)) return;
        const leftId = payload.playerId;
        pendingPeerRemovals.add(leftId);
        setConnectedPlayers(current => current.filter(id => id !== leftId));
        // 일시 비활성화 시 서버가 유지하는 색상 슬롯 보존
        if (payload.inactive) return;
        useNetworkStore.setState(state => {
          const playerColors = { ...state.playerColors };
          delete playerColors[leftId];
          return { playerColors };
        });
      });
      socket.connect();
    }).catch(error => { console.error('[Socket.IO] 연결 실패', error); useNetworkStore.setState({ connectionCheckComplete: true }); setConnectionState('disconnected'); });
    return () => {
      expectedPlanetRef.current = null;
      cancelSessionRequestRef.current?.();
      disposed = true; window.clearInterval(activityTimer); window.clearInterval(snowSubscriptionTimer);
      socketRef.current?.offAny(); socketRef.current?.removeAllListeners(); socketRef.current?.close();
      socketRef.current = null;
      invitePasswordRef.current = undefined; activityConnection.current.clear(); gate.clear();
      retainedSessionRef.current = { sessionId: '', generation: '' };
      clearRemoteNetworkState(); useNetworkStore.setState({ roomId: '', roomPlanet: '', initialSyncRoomId: '', pendingLocalRecovery: null, pendingKnockback: null, lastKnockbackAckId: '', playerColors: {} });
    };
  }, [handleInitial, handleMessage, handleSessionList, handleSessionUpdated, handleWorld, playerId]);

  const refreshSessions = useCallback(() => new Promise<RoomDocument[]>((resolve, reject) => {
    const socket = socketRef.current;
    if (!socket?.connected) { reject(new Error('실시간 서버에 연결되지 않았습니다.')); return; }
    const timer = window.setTimeout(() => { cleanup(); reject(new Error('세션 목록 요청 시간이 초과되었습니다.')); }, 8000);
    const listed = (payload: { sessions?: RoomDocument[] }) => {
      cleanup();
      const next = payload.sessions ?? [];
      setSessions(next);
      resolve(next);
    };
    const failed = (failedPayload: {message:string}) => { cleanup(); reject(new Error(failedPayload.message)); };
    const cleanup = () => { window.clearTimeout(timer); socket.off(socketEvents.listSessions, listed); socket.off(socketEvents.sessionError, failed); };
    socket.on(socketEvents.listSessions, listed); socket.on(socketEvents.sessionError, failed);
    socket.emit(socketEvents.listSessions, {});
  }), []);

  const requestSocketSession = useCallback((eventName: string, payload: { planet: string; sessionId?: string; [key: string]: unknown }) => new Promise<JoinedSessionPayload>((resolve, reject) => {
    cancelSessionRequestRef.current?.();
    const socket = socketRef.current;
    if (!socket?.connected) { reject(new Error('실시간 서버에 연결되지 않았습니다.')); return; }
    const timer = window.setTimeout(() => { cleanup(); reject(new SessionEntryError('SESSION_TIMEOUT', '실시간 세션 참가 시간이 초과되었습니다.')); }, SESSION_ENTRY_TIMEOUT_MS);
    const requestId = String(++sessionRequestSequence.current);
    const joined = (joinedPayload: JoinedSessionPayload) => {
      if (joinedPayload.requestId !== requestId || joinedPayload.session?.planet !== payload.planet) return;
      const target = payload.sessionId;
      if (target && joinedPayload.sessionId !== target) return;
      cleanup(); resolve(joinedPayload);
    };
    const failed = (failedPayload: { code: string; message: string; requestId?: string }) => {
      if (failedPayload.requestId !== undefined && failedPayload.requestId !== requestId) return;
      cleanup(); reject(new SessionEntryError(failedPayload.code, failedPayload.message));
    };
    const cleanup = () => {
      window.clearTimeout(timer); socket.off(socketEvents.joinedSession, joined); socket.off(socketEvents.sessionError, failed);
      cancelSessionRequestRef.current = null;
      expectedRequestIdRef.current = null;
    };
    cancelSessionRequestRef.current = () => { cleanup(); reject(new Error('Session entry cancelled.')); };
    socket.on(socketEvents.joinedSession, joined); socket.on(socketEvents.sessionError, failed);
    reconnectSessionRef.current = '';
    activityConnection.current.clear();
    clearRemoteNetworkState(); eventGate.current.clear(); roomIdRef.current = ''; setRoomId('');
    SnowDepthField.resetWorld();
    snowSyncRef.current?.reset();
    selectedSnowChunksRef.current = [];
    useNetworkStore.setState({ roomId: '', roomPlanet: '', initialSyncRoomId: '', pendingLocalRecovery: null, pendingKnockback: null, lastKnockbackAckId: '', playerColors: {} });
    expectedPlanetRef.current = payload.planet;
    expectedRequestIdRef.current = requestId;
    socket.emit(eventName, { ...payload, requestId });
  }), []);

  const activateRoom = useCallback((joined: JoinedSessionPayload) => {
    if (!expectedPlanetRef.current || joined.session?.planet !== expectedPlanetRef.current) return;
    receivedImpactsRef.current.clear();
    lastLocalSnowballRef.current = null;
    const targetRoomId = joined.sessionId;
    roomIdRef.current = targetRoomId; setRoomId(targetRoomId);
    const localName = useNameTagStore.getState().localName;
    const uid = joined.playerId || auth.currentUser?.uid;
    const members = joined.session?.members ?? [];
    if (uid && localName) emitMessage({ type: 'nameTagSync', data: { peerId: uid, displayName: localName, updatedAt: Date.now() } });
    setConnectedPlayers(members.filter(id => id !== uid));
    useSnowballStore.getState().resetLocalSnowball();
    useNetworkStore.setState({ roomId: targetRoomId, roomPlanet: joined.session!.planet, pendingKnockback: null, lastKnockbackAckId: '',
      playerColors: resolvePlayerColors(joined.playerColorSlots ?? {}) });
  }, [emitMessage]);

  const createRoom = useCallback(async (name: string, options: RoomOptions = {}) => {
    forgetSessionId();
    const joined = await requestSocketSession(socketEvents.createSession, {
      planet: getPlanet(),
      sessionName: name || '새 세션',
      maxPlayers: 20,
      autoMatch: Boolean(options.autoMatch),
      inviteOnly: Boolean(options.inviteOnly),
      invitePassword: options.invitePassword,
    });
    invitePasswordRef.current = options.invitePassword;
    activateRoom(joined);
    return joined.sessionId;
  }, [activateRoom, requestSocketSession]);

  const joinRoom = useCallback(async (id: string, password?: string) => {
    forgetSessionId();
    const joined = await requestSocketSession(socketEvents.joinSession, { sessionId: id, invitePassword: password, planet: getPlanet() });
    invitePasswordRef.current = password;
    activateRoom(joined);
  }, [activateRoom, requestSocketSession]);
  const leaveRoom = useCallback(async () => {
    expectedPlanetRef.current = null;
    cancelSessionRequestRef.current?.();
    reconnectSessionRef.current = '';
    forgetSessionId();
    const id = roomIdRef.current;
    if (!id && !socketRef.current?.connected) return;
    invitePasswordRef.current = undefined;
    activityConnection.current.clear();
    socketRef.current?.emit(socketEvents.leaveSession, {}); roomIdRef.current = ''; eventGate.current.clear(); setRoomId(''); setConnectedPlayers([]);
    useSnowballStore.getState().resetLocalSnowball();
    useNetworkStore.setState({ roomId: '', roomPlanet: '', initialSyncRoomId: '', pendingLocalRecovery: null, pendingKnockback: null, lastKnockbackAckId: '', playerColors: {} }); clearRemoteNetworkState();
    SnowDepthField.resetWorld();
    snowSyncRef.current?.reset();
    selectedSnowChunksRef.current = [];
  }, []);
  const disconnectAll = leaveRoom;

  const autoJoinRoom = useCallback(async (planet = getPlanet()) => {
    markLoading('session-join-request');
    const joined = await requestSocketSession(socketEvents.autoJoinSession, { planet });
    invitePasswordRef.current = undefined;
    activateRoom(joined);
    return joined.sessionId;
  }, [activateRoom, requestSocketSession]);

  useEffect(() => {
    const uid = playerId;
    const syncTransform = (position: NetworkTransform['position'], rotation: NetworkTransform['rotation'], isProne?: boolean) => emitMessage({
      type: 'transform',
      data: { position: {...position}, rotation: {...rotation}, isProne: Boolean(isProne),
        bodyScale: useProgressionStore.getState().snapshot.stats.bodyScale,
        appearance: useCharacterAppearanceStore.getState().appearance,
        knockbackAckId: useNetworkStore.getState().lastKnockbackAckId,
        scene: useSceneStore.getState().currentScene },
    });
    const syncNameTag = (displayName: string) => uid && emitMessage({ type: 'nameTagSync', data: { peerId: uid, displayName, updatedAt: Date.now() } });
    const syncWeaponFire = (data: WeaponFirePayload) => emitMessage({ type: 'weaponFire', data });
    const syncHitscanTargetCandidate = (data: WeaponHitscanCandidatePayload) => emitMessage({ type: 'weaponHitscanCandidate', data });
    const requestItemPickup = (data: ItemPickupRequestPayload) => emitMessage({ type: 'itemPickupRequest', data });
    const syncGrenadeThrow = (data: GrenadeThrowPayload) => emitMessage({ type: 'grenadeThrow', data });
    const syncGrenadeExplode = (data: GrenadeExplodePayload) => emitMessage({ type: 'grenadeExplode', data });
    const requestSnowImpactHillCreate = (request: SnowImpactHillCreateRequest) => {
      const values = [request.position?.x, request.position?.y, request.position?.z];
      if (!request.id || !values.every(Number.isFinite)
        || (request.sourceScore !== undefined && !Number.isFinite(request.sourceScore))) return;
      const sourceScore = request.sourceScore ?? useSnowballStore.getState().score;
      const data = createSnowImpactHillData(
        request.id,
        uid || 'local',
        request.position,
        sourceScore,
        request.createdAt ?? Date.now(),
      );
      data.restoreAreas = getSnowImpactHillRestoreAreas(data);
      if (!emitMessage({ type: 'snowImpactHill', data })) return;
      useSnowImpactHillStore.getState().addHill(data);
    };
    const requestSnowImpactHillCarve = (request: SnowImpactHillCarveRequest) => {
      if (!canSendActivity()) return;
      const now = performance.now();
      if (now - lastLocalCarveSentAtRef.current < 12) return;
      const values = [request.from?.x, request.from?.y, request.from?.z,
        request.to?.x, request.to?.y, request.to?.z, request.snowballRadius];
      if (!values.every(Number.isFinite) || request.snowballRadius <= 0 || request.snowballRadius > 3.5) return;
      const from = new THREE.Vector3(request.from.x, request.from.y, request.from.z);
      const to = new THREE.Vector3(request.to.x, request.to.y, request.to.z);
      if (from.distanceTo(to) > 20) return;
      lastLocalCarveSentAtRef.current = now;
      const results = useSnowImpactHillStore.getState().carveHills(from, to, request.snowballRadius);
      if (results.length === 0) return;
      const payload: SnowImpactHillCarveResult = {
        hills: results.filter(result => !result.removed).map(result => serializeSnowImpactHill(result.hill)),
        removedHillIds: results.filter(result => result.removed).map(result => result.hill.id),
        awardedPeerId: uid || 'local',
        awardedScore: results.reduce((sum, result) => sum + result.awardedScore, 0),
      };
      if (payload.awardedScore > 0) useSnowballStore.getState().queueScoreReward(payload.awardedScore);
      emitMessage({ type: 'snowImpactHillCarveResult', data: payload });
    };
    useNetworkStore.setState({ playerId: uid, connectionState, requestPlanetSession: autoJoinRoom, canSendActivity, syncTransform,
      syncChat: (data: ChatMessage) => emitMessage({type:'chat', data}), syncNameTag,
      syncSnowball: data => { lastLocalSnowballRef.current = data; emitMessage({type:'snowballSync', data}); },
      syncSnowballImpact: data => emitMessage({type:'snowballImpact', data}),
      syncObstacleBreak: data => emitMessage({type:'obstacleBreak', data}),
      syncSnowImpactHill: data => emitMessage({type:'snowImpactHill', data}),
      syncSnowTrail: data => {
        if (emitMessage({ type: 'snowTrail', data })) snowSyncRef.current?.trackLocal(data);
      },
      syncItemPickup: (data: ItemPickupPayload) => emitMessage({type:'itemPickup', data}),
      syncItemDebugSpawn: (data: ItemDebugSpawnPayload) => emitMessage({type:'itemDebugSpawn', data}),
      syncWeaponFire, syncHitscanTargetCandidate, requestItemPickup, syncGrenadeThrow, syncGrenadeExplode, requestSnowImpactHillCreate,
      requestSnowImpactHillCarve, requestPlayerRespawn: () => emitMessage({type:'playerRespawnRequest', data:{}}),
      selectProgression: data => emitMessage({ type: 'progressionSelectRequest', data }),
      syncProgression: () => emitMessage({ type: 'progressionSyncRequest', data: {} }),
      grantProgression: data => emitMessage({ type: 'progressionDebugGrant', data }),
      activateSkill: (skill) => emitMessage({ type: 'activeSkillRequest', data: skill ? { skill } : {} }),
      broadcastPlayerLeave: () => emitMessage({type:'playerDeathRequest', data:{}}), disconnectAll,
      requestBalanceSync: () => socketRef.current?.emit(socketEvents.balanceSync, {}),
      saveBalance: enemy => socketRef.current?.emit(socketEvents.balanceUpdate, enemy ? { enemy } : { reset: true }) });
  }, [autoJoinRoom, canSendActivity, connectionState, disconnectAll, emitMessage, playerId]);

  return { playerId, roomId, connectionState,
    connectedPlayers, sessions: sessions.filter(session => session.planet === selectedPlanet), refreshSessions,
    createRoom, joinRoom, leaveRoom, disconnectAll, autoJoinRoom };
};
