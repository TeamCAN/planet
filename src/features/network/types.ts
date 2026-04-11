import type { ChatMessage } from "@/features/social/chat/types";
import type { NameTagSyncPayload } from "@/features/nameTag/types";

// 네트워크로 전송되는 Transform 데이터 구조
// 플레이어의 위치(position)와 회전(rotation) 정보를 담음
export interface NetworkTransform {
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number }; // Quaternion 형식
}

// 눈덩이 동기화 데이터 구조
export interface SnowballSyncPayload {
    snowballId: string;  // crypto.randomUUID()로 생성된 고유 ID
    ownerPeerId: string;
    position: { x: number; y: number; z: number };
    radius: number;
}

// 네트워크 메시지 타입 정의
export type NetworkMessage =
    | { type: "transform"; data: NetworkTransform; senderId?: string }
    | { type: "playerJoin"; data: NetworkTransform; senderId?: string }
    | { type: "playerLeave"; data: NetworkTransform; senderId?: string }
    | { type: "chat"; data: ChatMessage; senderId?: string }
    | { type: "nameTagSync"; data: NameTagSyncPayload; senderId?: string }
    | { type: "snowballSync"; data: SnowballSyncPayload; senderId?: string };

