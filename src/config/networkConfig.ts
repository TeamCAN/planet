// ─── 네트워크 틱 설정 ────────────────────────────────────────────────────────
// 여기서 수치를 바꾸면 전체 네트워크 타이밍이 일괄 적용됩니다.

/** 초당 네트워크 업데이트 횟수 (Hz) */
export const NETWORK_TICK_RATE = 30;

/** 네트워크 틱 간격 (ms) */
export const NETWORK_TICK_INTERVAL = 1000 / NETWORK_TICK_RATE;
