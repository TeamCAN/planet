/**
 * 제네릭 비동기 액션 훅
 * 모든 비동기 작업에 재사용 가능한 loading/error/data 상태 관리 훅
 *
 * 사용 예시:
 *   const { execute, loading, error, data } = useAsyncAction<User>();
 *   await execute(() => fetchUser(id));
 */

import { useState, useCallback } from "react";
import type { AsyncState } from "@/shared/types/async";

export const useAsyncAction = <T>() => {
  const [state, setState] = useState<AsyncState<T>>({
    data: null,
    loading: false,
    error: null,
  });

  /** 비동기 함수를 실행하고 loading/error/data 상태를 자동 관리한다 */
  const execute = useCallback(async (fn: () => Promise<T>): Promise<T | null> => {
    setState({ data: null, loading: true, error: null });
    try {
      const result = await fn();
      setState({ data: result, loading: false, error: null });
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setState({ data: null, loading: false, error: message });
      return null;
    }
  }, []);

  /** 상태를 초기값으로 리셋한다 */
  const reset = useCallback(() => {
    setState({ data: null, loading: false, error: null });
  }, []);

  return { ...state, execute, reset };
};
