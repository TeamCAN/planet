import { useEffect, useState } from 'react';
import { scheduleLoadingTask } from '@/global/utils/loadingScheduler';

export function useProgressiveMeshCount(total: number, perFrame = 4) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (count >= total) return;
    // 큰 React/R3F 메시 트리의 생성·커밋 비용 분산
    return scheduleLoadingTask(() => setCount((current) => Math.min(total, current + perFrame)));
  }, [count, perFrame, total]);
  return Math.min(count, total);
}
