/**
 * 제네릭 비동기 상태 타입
 * 모든 비동기 작업(auth, DB, API 등)에서 공통으로 사용하는 상태 구조
 */
export interface AsyncState<T> {
  /** 비동기 작업의 결과 데이터 */
  data: T | null;
  /** 로딩 중 여부 */
  loading: boolean;
  /** 에러 메시지 (없으면 null) */
  error: string | null;
}
