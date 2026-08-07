import type { ChatMessage } from "@/features/social/chat/types";
import type { NameTagSyncPayload } from "@/features/nameTag/types";

// 원격 플레이어의 위치/회전 상태
export interface NetworkTransform {
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number };
}

// 눈덩이 오브젝트의 네트워크 동기화 페이로드
export interface SnowballSyncPayload {
    snowballId: string;
    ownerPeerId: string;
    radius: number;
    position?: { x: number; y: number; z: number };
    rotation?: { x: number; y: number; z: number; w: number };
}

export interface SnowImpactHillSyncPayload {
    id: string;
    position: { x: number; y: number; z: number };
    radius: number;
    sourcePeerId?: string;
}

export interface SnowTrailSyncPayload {
    id: string;
    from: { x: number; y: number; z: number };
    to: { x: number; y: number; z: number };
    radius: number;
    sourcePeerId?: string;
}

// 신규 클라이언트에게 전송되는 전체 게임 상태 스냅샷
export interface InitialSyncPayload {
    players: Record<string, NetworkTransform>;
    snowballs: Record<string, SnowballSyncPayload>;
    nameTags: Record<string, NameTagSyncPayload>;
    snowImpactHills?: SnowImpactHillSyncPayload[];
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
    | { type: "snowTrail"; data: SnowTrailSyncPayload; senderId?: string }
    | { type: "initialSync"; data: InitialSyncPayload; senderId?: string }
    | { type: "worldState"; data: WorldStateData; senderId?: string };
