import { areLoadingTasksPaced, yieldToLoadingTask } from '@/global/utils/loadingScheduler';

export function createPreparationBudget({
  now = () => performance.now(),
  yieldTask = yieldToLoadingTask,
  paced = areLoadingTasksPaced,
} = {}) {
  let startedAt = now();
  let batches = 0;
  return async (hasMoreWork: boolean) => {
    batches += 1;
    if (!hasMoreWork) return;
    // 짧은 배치만 묶고 시간 예산 또는 제출 횟수에 도달하면 프레임 양보
    if (paced() || now() - startedAt >= 8 || batches >= 4) {
      await yieldTask();
      startedAt = now();
      batches = 0;
    }
  };
}
