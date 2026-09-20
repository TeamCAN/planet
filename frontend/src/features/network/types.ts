import type { ChatMessage } from "@/features/social/chat/types";
import type { NameTagSyncPayload } from "@/features/nameTag/types";
import type { SnowImpactHillData } from "@/features/planet/snow";

// 원격 플레이어의 위치/회전 상태
export interface NetworkTransform {
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number };
    isProne?: boolean;
}

// 눈덩이 오브젝트의 네트워크 동기화 페이로드
export interface SnowballSyncPayload {
    snowballId: string;
    ownerPeerId: string;
    radius: number;
    position?: { x: number; y: number; z: number };
    rotation?: { x: number; y: number; z: number; w: number };
    bonusScore?: number;
    totalScore?: number;
}

export type SnowImpactHillSyncPayload = SnowImpactHillData;

export interface SnowImpactHillCreateRequest {
    id: string;
    position: { x: number; y: number; z: number };
    createdAt?: number;
}

export interface SnowImpactHillCarveRequest {
    from: { x: number; y: number; z: number };
    to: { x: number; y: number; z: number };
    snowballRadius: number;
}

export interface SnowImpactHillCarveResult {
    hills: SnowImpactHillData[];
    removedHillIds: string[];
    awardedPeerId: string;
    awardedScore: number;
}

export interface SnowImpactHillRemovePayload {
    id: string;
}

export interface SnowTrailSyncPayload {
    id: string;
    from: { x: number; y: number; z: number };
    to: { x: number; y: number; z: number };
    radius: number;
    sourcePeerId?: string;
}

export interface WeaponFirePayload {
    shotId: string;
    weaponId: "RIFLE" | "PISTOL";
    origin: { x: number; y: number; z: number };
    muzzleOrigin?: { x: number; y: number; z: number };
    direction: { x: number; y: number; z: number };
    firedAt: number;
}

export interface GrenadeThrowPayload {
    grenadeId: string;
    ownerPeerId: string;
    throwableId: "FRAG_GRENADE";
    position: { x: number; y: number; z: number };
    velocity: { x: number; y: number; z: number };
    remainingFuseMs: number;
    firedAt: number;
}

export interface GrenadeExplodePayload {
    grenadeId: string;
    ownerPeerId: string;
    position: { x: number; y: number; z: number };
    explodedAt: number;
}

// 아이템 획득 알림.
// 슬롯 위치는 모든 클라이언트가 같은 절차 배치에서 계산하므로 좌표는 보내지 않는다.
// 리스폰도 pickedAt 기준으로 각자 판정하므로 리스폰 메시지는 없다.
export interface ItemPickupPayload {
    slotId: string;
    // 보낸 쪽의 로컬 시각(초). 수신 측은 시계 차이를 피하려고 이 값을 만료 판정에 쓰지 않는다.
    pickedAt: number;
    pickedBy?: string;
    // initialSync 전용: 서버가 계산해준 남은 리스폰 시간(ms)
    remainingMs?: number;
}

// Leva 디버그 패널로 띄운 임시 아이템. 고정 슬롯과 달리 좌표를 계산으로 얻을 수 없어
// 위치까지 함께 보낸다. 서버에 보관하지 않으므로 이후 접속자에게는 전달되지 않는다.
export interface ItemDebugSpawnPayload {
    slotId: string;
    itemType: string;
    position: { x: number; y: number; z: number };
    up: { x: number; y: number; z: number };
}

// 신규 클라이언트에게 전송되는 전체 게임 상태 스냅샷
export interface InitialSyncPayload {
    players: Record<string, NetworkTransform>;
    snowballs: Record<string, SnowballSyncPayload>;
    nameTags: Record<string, NameTagSyncPayload>;
    snowImpactHills?: SnowImpactHillSyncPayload[];
    items?: Record<string, ItemPickupPayload>;
}

// 호스트가 매 틱 브로드캐스트하는 배치 상태 (transform + snowball 통합)
export interface WorldStateData {
    transforms: Record<string, NetworkTransform>;
    snowballs: Record<string, SnowballSyncPayload>;
}

export interface RoomDocument {
    sessionId: string;
    sessionName: string;
    members: string[];
    maxPlayers: number;
    autoMatch: boolean;
    inviteOnly: boolean;
    createdAt: number;
    updatedAt: number;
}

export interface RoomOptions {
    autoMatch?: boolean;
    inviteOnly?: boolean;
    invitePassword?: string;
}

// 현재 세션에서의 네트워크 역할
export type NetworkRole = "host" | "client" | "solo";

// 피어 간 주고받는 모든 메시지의 판별 유니온 타입
export type NetworkMessage =
    | { type: "transform"; data: NetworkTransform; senderId?: string }
    | { type: "playerJoin"; data: NetworkTransform; senderId?: string }
    | { type: "playerLeave"; data?: null; senderId?: string }
    | { type: "chat"; data: ChatMessage; senderId?: string }
    | { type: "nameTagSync"; data: NameTagSyncPayload; senderId?: string }
    | { type: "snowballSync"; data: SnowballSyncPayload; senderId?: string }
    | { type: "snowImpactHill"; data: SnowImpactHillSyncPayload; senderId?: string }
    | { type: "snowImpactHillCreateRequest"; data: SnowImpactHillCreateRequest; senderId?: string }
    | { type: "snowImpactHillCarveRequest"; data: SnowImpactHillCarveRequest; senderId?: string }
    | { type: "snowImpactHillCarveResult"; data: SnowImpactHillCarveResult; senderId?: string }
    | { type: "snowImpactHillRemove"; data: SnowImpactHillRemovePayload; senderId?: string }
    | { type: "snowTrail"; data: SnowTrailSyncPayload; senderId?: string }
    | { type: "itemPickup"; data: ItemPickupPayload; senderId?: string }
    | { type: "itemDebugSpawn"; data: ItemDebugSpawnPayload; senderId?: string }
    | { type: "weaponFire"; data: WeaponFirePayload; senderId?: string }
    | { type: "grenadeThrow"; data: GrenadeThrowPayload; senderId?: string }
    | { type: "grenadeExplode"; data: GrenadeExplodePayload; senderId?: string }
    | { type: "initialSync"; data: InitialSyncPayload; senderId?: string }
    | { type: "worldState"; data: WorldStateData; senderId?: string };
