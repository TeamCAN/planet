import type { CharacterAppearance } from '@/features/player/customization';
import type { ChatMessage } from "@/features/social/chat/types";
import type { NameTagSyncPayload } from "@/features/nameTag/types";
import type { SnowImpactHillData } from "@/features/planet/snow";
import type { HitscanTargetCandidatePayload } from "@/core/events/HitscanHit";
import type { ItemType } from "@/features/items/types";
import type { SecondaryWeaponId } from "@/features/weapon/weaponDefs";
import type { ProgressionDebugGrant, ProgressionSelectRequest, ProgressionSnapshot } from '@/features/progression/types';

// 원격 플레이어의 위치/회전 상태
export interface NetworkTransform {
    appearance?: CharacterAppearance;
    scene?: string;
    knockbackAckId?: string;
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number };
    isProne?: boolean;
    // 작아지기 증강으로 줄어든 몸 크기 배율(1이 기본)
    bodyScale?: number;
}

// 눈덩이 오브젝트의 네트워크 동기화 페이로드
export interface SnowballSyncPayload {
    snowballId: string;
    ownerPeerId: string;
    // 점수가 권위 상태이며 radius는 이 값에서 역산한 네트워크 스냅샷
    radius: number;
    position?: { x: number; y: number; z: number };
    rotation?: { x: number; y: number; z: number; w: number };
    /** @deprecated 구버전 페이로드 승격용 */
    bonusScore?: number;
    totalScore?: number;
    // 소유자가 보고하는 자신의 실제 이동 속력(world unit/s)과 대쉬 여부 — 피격자가 이 눈덩이에
    // 맞았을 때 위치 변화로 속도를 역산/추정하지 않고 정확한 값을 쓸 수 있도록 한다. optional로
    // 두는 이유는 구버전/테스트 더미처럼 이 필드를 안 보내는 페이로드와의 하위 호환을 위함.
    velocity?: number;
    isAirborne?: boolean;
    isDashing?: boolean;
    isInvulnerable?: boolean;
    impact?: SnowballImpactPayload;
}

export interface SnowballImpactPayload {
    id: string;
    targetPeerId: string;
    targetPosition?: { x: number; y: number; z: number };
    knockbackAckId?: string;
    hitPosition: { x: number; y: number; z: number };
    impactRadius: number;
    impactSpeed: number;
    wasDashing?: boolean;
    direction: { x: number; y: number; z: number };
    // 가격자 점수. 피격자가 질량비 피해를 계산하는 데 쓴다. 서버가 동기화된 점수로 덮어쓴다.
    attackerScore?: number;
    // 서버가 확정한 피격자의 균열 스택(이번 피격 포함). 서버만 채운다.
    crackStacks?: number;
}

// 큰 눈덩이에 부서진 소형 장애물(나무/돌)의 배치 id 목록
export interface ObstacleBreakPayload {
    ids: string[];
}

export type SnowImpactHillSyncPayload = SnowImpactHillData;

export interface SnowImpactHillCreateRequest {
    id: string;
    position: { x: number; y: number; z: number };
    sourceScore?: number;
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
    // 보조무기 슬롯이 종결 무기일 때만 실린다. 받는 쪽의 이펙트 구분에 쓴다.
    secondary?: SecondaryWeaponId;
    origin: { x: number; y: number; z: number };
    tracerTarget?: { x: number; y: number; z: number };
    muzzleOrigin?: { x: number; y: number; z: number };
    direction: { x: number; y: number; z: number };
    firedAt: number;
}

export type WeaponHitscanCandidatePayload = HitscanTargetCandidatePayload;

// 서버 authoritative enemy 상태 (DedicatedRoomRuntime.EnemySnapshot과 계약 일치)
export interface EnemyServerState {
    hitSequence?: number;
    hitWeapon?: "RIFLE" | "PISTOL";
    hitDirection?: { x: number; y: number; z: number };
    id: string;
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number };
    hp: number;
    maxHp: number;
    isElite: boolean;
    moveSpeed: number;
    type?: EnemyType;
}

export type EnemyType = "MELEE" | "RANGED" | "BOSS";

export interface EnemyStatePayload {
    enemies: EnemyServerState[];
}

// 서버가 시뮬레이션하는 원거리 몹 유도탄 (DedicatedRoomRuntime.EnemyProjectileState와 계약 일치)
export interface EnemyProjectileState {
    id: string;
    position: { x: number; y: number; z: number };
    direction: { x: number; y: number; z: number };
    speed: number;
}

export interface EnemyProjectileImpact {
    id: string;
    position: { x: number; y: number; z: number };
}

export interface EnemyProjectilesPayload {
    projectiles: EnemyProjectileState[];
    impacts: EnemyProjectileImpact[];
}

// 서버 authoritative enemy 사망 이벤트 (DedicatedRoomRuntime.EnemyDeathEvent와 계약 일치)
export interface EnemyHitServerEvent {
    id: string;
    hitSequence: number;
    position: { x: number; y: number; z: number };
    direction: { x: number; y: number; z: number };
    weapon: "RIFLE" | "PISTOL";
    isElite: boolean;
    killed: boolean;
}

export interface EnemyDeathServerEvent {
    id: string;
    position: { x: number; y: number; z: number };
    isElite: boolean;
}

// 서버 authoritative item 상태 (DedicatedRoomRuntime.ItemSnapshot과 계약 일치)
export interface ItemServerState {
    id: string;
    itemType: ItemType;
    position: { x: number; y: number; z: number };
    up: { x: number; y: number; z: number };
    active: boolean;
}

export interface ItemStatePayload {
    items: ItemServerState[];
}

// 서버 authoritative item pickup 결과 (DedicatedRoomRuntime.ItemPickupResult와 계약 일치).
// 요청을 보낸 소켓에게만 direct send되므로 targetPeerId가 필요 없다.
export interface ItemPickupResultServerEvent {
    itemId: string;
    itemType: ItemType;
}

// 서버 authoritative enemy contact damage 이벤트 (DedicatedRoomRuntime.ContactDamageEvent와 계약 일치).
// 요청을 보낸 소켓이 아니라 피해 대상의 소켓에만 direct send되므로, 수신 자체가 곧 "나에게 온 피해"다.
export type PlayerDamageKind = 'HITSCAN' | 'MELEE' | 'PROJECTILE' | 'EXPLOSION' | 'BLEED' | 'ENVIRONMENT';

export interface PlayerDamagePayload {
    sourcePosition?: { x: number; y: number; z: number } | null;
    damageKind?: PlayerDamageKind | null;
    playerId?: string;
    healthRevision?: number;
    maxHealth?: number;
    initialSync?: boolean;
    hp: number;
    damage: number;
    // 사망 시 서버가 판정한 처치자 (Ember: 치명타 공격자, Snow: 최근 눈덩이 가격자)
    killerId?: string | null;
}

export interface ItemPickupRequestPayload {
    itemId: string;
    position: { x: number; y: number; z: number };
    requestedAt: number;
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
    // Visual radius only; the server still computes all damage from progression.
    explosionRadius?: number;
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
    playerKills?: Record<string, number>;
    knockbackAcks?: Record<string, string>;
    inactivePlayerIds?: string[];
    snowAlgorithmVersion?: number;
    healthRevisions?: Record<string, number>;
    progression?: ProgressionSnapshot;
    playerHealth?: Record<string, number>;
    // 스폰 무적 중인 플레이어별 남은 시간(ms)
    spawnProtection?: Record<string, number>;
    players: Record<string, NetworkTransform>;
    snowballs: Record<string, SnowballSyncPayload>;
    nameTags: Record<string, NameTagSyncPayload>;
    snowImpactHills?: SnowImpactHillSyncPayload[];
    itemPickups?: Record<string, ItemPickupPayload>;
    enemies?: EnemyServerState[];
    items?: ItemServerState[];
}

// 호스트가 매 틱 브로드캐스트하는 배치 상태 (transform + snowball 통합)
export interface WorldStateData {
    playerKills?: Record<string, number>;
    transforms: Record<string, NetworkTransform>;
    snowballs: Record<string, SnowballSyncPayload>;
    // 이번 틱에 새로 부여된 스폰 무적의 남은 시간(ms)
    spawnProtection?: Record<string, number>;
}

export interface RoomDocument {
    planet: string;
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

// 피어 간 주고받는 모든 메시지의 판별 유니온 타입
export type NetworkMessage =
    | { type: "playerDeathRequest"; data: Record<string, never>; senderId?: string }
    | { type: "playerRespawnRequest"; data: Record<string, never>; senderId?: string }
    | { type: "transform"; data: NetworkTransform; senderId?: string }
    | { type: "playerJoin"; data: NetworkTransform; senderId?: string }
    | { type: "playerLeave"; data?: null; senderId?: string }
    | { type: "chat"; data: ChatMessage; senderId?: string }
    | { type: "nameTagSync"; data: NameTagSyncPayload; senderId?: string }
    | { type: "snowballSync"; data: SnowballSyncPayload; senderId?: string }
    | { type: "snowballImpact"; data: SnowballImpactPayload; senderId?: string }
    | { type: "obstacleBreak"; data: ObstacleBreakPayload; senderId?: string }
    | { type: "snowImpactHill"; data: SnowImpactHillSyncPayload; senderId?: string }
    | { type: "snowImpactHillCreateRequest"; data: SnowImpactHillCreateRequest; senderId?: string }
    | { type: "snowImpactHillCarveRequest"; data: SnowImpactHillCarveRequest; senderId?: string }
    | { type: "snowImpactHillCarveResult"; data: SnowImpactHillCarveResult; senderId?: string }
    | { type: "snowImpactHillRemove"; data: SnowImpactHillRemovePayload; senderId?: string }
    | { type: "snowTrail"; data: SnowTrailSyncPayload; senderId?: string }
    | { type: "snowTrailApplied"; data: SnowTrailSyncPayload & { revisions: Record<string, number> }; senderId?: string }
    | { type: "snowTrailRejected"; data: { id: string; reason?: string }; senderId?: string }
    | { type: "snowRestoreApplied"; data: { id: string; areas: Array<{ center: { x: number; y: number; z: number }; radius: number }>; revisions: Record<string, number> }; senderId?: string }
    | { type: "snowImpactHillRejected"; data: { id: string }; senderId?: string }
    | { type: "itemPickup"; data: ItemPickupPayload; senderId?: string }
    | { type: "itemDebugSpawn"; data: ItemDebugSpawnPayload; senderId?: string }
    | { type: "weaponFire"; data: WeaponFirePayload; senderId?: string }
    | { type: "weaponHitscanCandidate"; data: WeaponHitscanCandidatePayload; senderId?: string }
    | { type: "itemPickupRequest"; data: ItemPickupRequestPayload; senderId?: string }
    | { type: 'progressionSelectRequest'; data: ProgressionSelectRequest; senderId?: string }
    | { type: 'progressionSyncRequest'; data: Record<string, never>; senderId?: string }
    | { type: 'activeSkillRequest'; data: { skill?: 'ROCKET_JUMP' }; senderId?: string }
    | { type: 'progressionDebugGrant'; data: ProgressionDebugGrant; senderId?: string }
    | { type: "grenadeThrow"; data: GrenadeThrowPayload; senderId?: string }
    | { type: "grenadeExplode"; data: GrenadeExplodePayload; senderId?: string }
    | { type: "initialSync"; data: InitialSyncPayload; senderId?: string }
    | { type: "worldState"; data: WorldStateData; senderId?: string };
