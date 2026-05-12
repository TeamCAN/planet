import type { ChatMessage } from "@/features/social/chat/types";
import type { NameTagSyncPayload } from "@/features/nameTag/types";

export interface NetworkTransform {
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number };
}

export interface SnowballSyncPayload {
    snowballId: string;
    ownerPeerId: string;
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number };
    radius: number;
}

// 신규 클라이언트에게 전송되는 전체 게임 상태 스냅샷
export interface InitialSyncPayload {
    players: Record<string, NetworkTransform>;
    snowballs: Record<string, SnowballSyncPayload>;
    nameTags: Record<string, NameTagSyncPayload>;
}

export type NetworkRole = "host" | "client" | "solo";

export type NetworkMessage =
    | { type: "transform"; data: NetworkTransform; senderId?: string }
    | { type: "playerJoin"; data: NetworkTransform; senderId?: string }
    | { type: "playerLeave"; data: NetworkTransform; senderId?: string }
    | { type: "chat"; data: ChatMessage; senderId?: string }
    | { type: "nameTagSync"; data: NameTagSyncPayload; senderId?: string }
    | { type: "snowballSync"; data: SnowballSyncPayload; senderId?: string }
    | { type: "initialSync"; data: InitialSyncPayload; senderId?: string }
    | { type: "worldState"; data: Record<string, NetworkTransform>; senderId?: string };
