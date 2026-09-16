import { useEffect, useRef } from 'react';
import { useProgress } from '@react-three/drei';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import {
  useGpuPreparationTasks,
  type GpuPreparationTask,
} from '@/features/graphic/gpuPreparation/GpuPreparationRegistry';

export default function ShaderCompileTracker({ waitForGameplay = true }: { waitForGameplay?: boolean }) {
  const preparedTaskIdsRef = useRef(new Set<number>());
  const compileQueueRef = useRef<Promise<void>>(Promise.resolve());
  const lastRequestKeyRef = useRef('');
  const { active, progress, total } = useProgress();
  const preparationTasks = useGpuPreparationTasks();
  const sceneReady = useLoadingStore((state) => state.sceneProgress >= 100);
  const spawnReady = useLoadingStore((state) => state.playerSpawnStatus !== 'resolving');
  const resourcesReady = !active
    && (total === 0 || progress >= 100);
  const readyForFinalPass = !waitForGameplay || (sceneReady && spawnReady);

  useEffect(() => {
    if (!resourcesReady) return;

    const requestKey = [
      total,
      readyForFinalPass ? 'final' : 'initial',
      preparationTasks.map((task) => task.id).join(','),
    ].join('|');
    if (requestKey === lastRequestKeyRef.current) return;
    lastRequestKeyRef.current = requestKey;

    let disposed = false;
    const firstFrame = requestAnimationFrame(() => {
      compileQueueRef.current = compileQueueRef.current.then(async () => {
        if (disposed) return;
        const loadingStore = useLoadingStore.getState();
        const nextFrame = createNextFrame();
        const customTasks = preparationTasks.filter((task) => (
          task.prepare && !preparedTaskIdsRef.current.has(task.id)
        ));
        loadingStore.setShaderStatus('compiling');
        loadingStore.beginGpuPreparation(customTasks.length);
        try {
          await prepareRegisteredGpuTasks(
            preparationTasks,
            customTasks,
            preparedTaskIdsRef.current,
            nextFrame,
            (completed, label) => useLoadingStore.getState().setGpuPreparationCompleted(completed, label),
            () => disposed,
          );
        } catch (error: unknown) {
          if (disposed) return;
          useLoadingStore.getState().setShaderStatus('idle');
          lastRequestKeyRef.current = '';
          console.error('셰이더 사전 컴파일 실패', error);
          return;
        }
        if (!disposed && readyForFinalPass) useLoadingStore.getState().setShaderStatus('complete');
      });
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(firstFrame);
      if (lastRequestKeyRef.current === requestKey) lastRequestKeyRef.current = '';
    };
  }, [preparationTasks, readyForFinalPass, resourcesReady, total]);

  return null;
}

function createNextFrame(): () => Promise<void> {
  return () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

async function prepareRegisteredGpuTasks(
  registeredTasks: readonly GpuPreparationTask[],
  customTasks: readonly GpuPreparationTask[],
  preparedTaskIds: Set<number>,
  nextFrame: () => Promise<void>,
  onProgress: (completed: number, label: string) => void,
  isCancelled: () => boolean,
): Promise<void> {
  let completed = 0;
  try {
    // 기존 비동기 준비 단계의 취소 확인 시점 유지
    await Promise.resolve();
    if (isCancelled()) return;
    for (const task of registeredTasks) {
      if (!task.prepare) task.reveal();
    }

    for (const task of customTasks) {
      if (isCancelled()) return;
      onProgress(completed, task.label);
      await nextFrame();
      // 동기 후처리 준비 전에 갱신된 단계가 실제 화면에 그려질 시간 확보
      await nextFrame();
      if (isCancelled()) return;
      await task.prepare?.();
      completed += 1;
      onProgress(completed, task.label);
      preparedTaskIds.add(task.id);
      task.reveal();
      await nextFrame();
    }
  } catch (error) {
    for (const task of registeredTasks) task.reveal();
    throw error;
  }
}
