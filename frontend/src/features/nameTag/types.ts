// 각 플레이어의 이름표 메타데이터
export interface NameTagMeta {
    displayName: string;
    updatedAt: number; // 타임스탬프 기반 충돌 해결용
}

// 전체 이름표 상태: peerId → 메타데이터
export type NameTagState = Record<string, NameTagMeta>;

// 네트워크로 전송되는 이름표 동기화 페이로드
export interface NameTagSyncPayload {
    peerId: string;       // 이름표의 주인 peer ID
    displayName: string;
    updatedAt: number;
}
