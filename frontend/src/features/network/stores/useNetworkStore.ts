import { create } from 'zustand';
import type { ChatMessage } from '@/features/social/chat/types';
import type {
  GrenadeExplodePayload,
  GrenadeThrowPayload,
  ItemDebugSpawnPayload,
  ItemPickupPayload,
  NetworkTransform,
  SnowballSyncPayload,
  SnowImpactHillCarveRequest,
  SnowImpactHillCreateRequest,
  SnowImpactHillSyncPayload,
  SnowTrailSyncPayload,
  WeaponFirePayload,
} from '../types';
import type { NetworkRole } from '../types';

export type ConnectionState = 'disconnected' | 'connecting' | 'connected';
export const useNetworkStore = create<{
  playerId: string; roomId: string; role: NetworkRole; connectionState: ConnectionState; spawnRequestId: number;
  syncTransform: ((p: NetworkTransform['position'], q: NetworkTransform['rotation'], isProne?: boolean) => void) | null;
  syncChat: ((m: ChatMessage) => void) | null; syncNameTag: ((name: string) => void) | null;
  syncSnowball: ((p: SnowballSyncPayload) => void) | null;
  syncSnowImpactHill: ((p: SnowImpactHillSyncPayload) => void) | null;
  syncSnowTrail: ((p: SnowTrailSyncPayload) => void) | null;
  syncItemPickup: ((p: ItemPickupPayload) => void) | null;
  syncItemDebugSpawn: ((p: ItemDebugSpawnPayload) => void) | null;
  syncWeaponFire: ((p: WeaponFirePayload) => void) | null;
  syncGrenadeThrow: ((p: GrenadeThrowPayload) => void) | null;
  syncGrenadeExplode: ((p: GrenadeExplodePayload) => void) | null;
  requestSnowImpactHillCreate: ((p: SnowImpactHillCreateRequest) => void) | null;
  requestSnowImpactHillCarve: ((p: SnowImpactHillCarveRequest) => void) | null;
  broadcastPlayerLeave: (() => void) | null; disconnectAll: (() => Promise<void>) | null;
}>(() => ({ playerId: '', roomId: '', role: 'solo', connectionState: 'disconnected', spawnRequestId: 0,
  syncTransform: null, syncChat: null, syncNameTag: null, syncSnowball: null,
  syncSnowImpactHill: null, syncSnowTrail: null, syncItemPickup: null, syncItemDebugSpawn: null, syncWeaponFire: null,
  syncGrenadeThrow: null, syncGrenadeExplode: null,
  requestSnowImpactHillCreate: null, requestSnowImpactHillCarve: null,
  broadcastPlayerLeave: null, disconnectAll: null,
}));
