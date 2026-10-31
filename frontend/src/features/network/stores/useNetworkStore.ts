import { create } from 'zustand';
import type { ProgressionDebugGrant, ProgressionSelectRequest } from '@/features/progression/types';
import type { ChatMessage } from '@/features/social/chat/types';
import type {
  GrenadeExplodePayload,
  GrenadeThrowPayload,
  ItemDebugSpawnPayload,
  ItemPickupPayload,
  ItemPickupRequestPayload,
  NetworkTransform,
  ObstacleBreakPayload,
  SnowballSyncPayload,
  SnowballImpactPayload,
  SnowImpactHillCarveRequest,
  SnowImpactHillCreateRequest,
  SnowImpactHillSyncPayload,
  SnowTrailSyncPayload,
  WeaponFirePayload,
  WeaponHitscanCandidatePayload,
} from '../types';

export type ConnectionState = 'disconnected' | 'connecting' | 'connected';
export const useNetworkStore = create<{
  playerId: string; roomId: string; roomPlanet: string; connectionState: ConnectionState; connectionCheckComplete: boolean; spawnRequestId: number; initialSyncRoomId: string;
  playerColors: Record<string, string>;
  playerKills: Record<string, number>;
  pendingLocalRecovery: { transform: NetworkTransform; snowball?: SnowballSyncPayload; preserveHeading?: boolean } | null;
  pendingKnockback: { position: NetworkTransform['position']; ackId: string } | null;
  lastKnockbackAckId: string;
  requestPlanetSession: ((planet: string) => Promise<string>) | null;
  canSendActivity: (() => boolean) | null;
  syncTransform: ((p: NetworkTransform['position'], q: NetworkTransform['rotation'], isProne?: boolean) => void) | null;
  syncChat: ((m: ChatMessage) => void) | null; syncNameTag: ((name: string) => void) | null;
  syncSnowball: ((p: SnowballSyncPayload) => void) | null;
  syncSnowballImpact: ((p: SnowballImpactPayload) => void) | null;
  syncObstacleBreak: ((p: ObstacleBreakPayload) => void) | null;
  syncSnowImpactHill: ((p: SnowImpactHillSyncPayload) => void) | null;
  syncSnowTrail: ((p: SnowTrailSyncPayload) => void) | null;
  syncItemPickup: ((p: ItemPickupPayload) => void) | null;
  syncItemDebugSpawn: ((p: ItemDebugSpawnPayload) => void) | null;
  syncWeaponFire: ((p: WeaponFirePayload) => void) | null;
  syncHitscanTargetCandidate: ((p: WeaponHitscanCandidatePayload) => void) | null;
  requestItemPickup: ((p: ItemPickupRequestPayload) => void) | null;
  selectProgression: ((p: ProgressionSelectRequest) => void) | null;
  syncProgression: (() => void) | null;
  grantProgression: ((p: ProgressionDebugGrant) => void) | null;
  // 인자가 없으면 보호막, 'ROCKET_JUMP'면 로켓 점프
  activateSkill: ((skill?: 'ROCKET_JUMP') => void) | null;
  syncGrenadeThrow: ((p: GrenadeThrowPayload) => void) | null;
  syncGrenadeExplode: ((p: GrenadeExplodePayload) => void) | null;
  requestSnowImpactHillCreate: ((p: SnowImpactHillCreateRequest) => void) | null;
  requestSnowImpactHillCarve: ((p: SnowImpactHillCarveRequest) => void) | null;
  requestPlayerRespawn: (() => void) | null;
  broadcastPlayerLeave: (() => void) | null; disconnectAll: (() => Promise<void>) | null;
  requestBalanceSync: (() => void) | null;
  // null resets the server balance to its built-in defaults.
  saveBalance: ((enemy: Record<string, unknown> | null) => void) | null;
}>(() => ({ playerId: '', roomId: '', roomPlanet: '', connectionState: 'disconnected', connectionCheckComplete: false, spawnRequestId: 0, initialSyncRoomId: '', playerColors: {}, playerKills: {},
  pendingLocalRecovery: null, pendingKnockback: null, lastKnockbackAckId: '',
  requestPlanetSession: null,
  canSendActivity: null,
  syncTransform: null, syncChat: null, syncNameTag: null, syncSnowball: null, syncSnowballImpact: null, syncObstacleBreak: null,
  syncSnowImpactHill: null, syncSnowTrail: null, syncItemPickup: null, syncItemDebugSpawn: null, syncWeaponFire: null,
  syncHitscanTargetCandidate: null, requestItemPickup: null,
  selectProgression: null, syncProgression: null, grantProgression: null, activateSkill: null,
  syncGrenadeThrow: null, syncGrenadeExplode: null,
  requestSnowImpactHillCreate: null, requestSnowImpactHillCarve: null,
  requestPlayerRespawn: null, broadcastPlayerLeave: null, disconnectAll: null,
  requestBalanceSync: null, saveBalance: null,
}));

export const canPerformNetworkActivity = () => {
  const network = useNetworkStore.getState();
  return !network.roomId || network.canSendActivity?.() === true;
};
