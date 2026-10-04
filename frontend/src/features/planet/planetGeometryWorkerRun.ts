import type {
  PlanetGeometryCompleteResponse,
  PlanetGeometryWorkerResponse,
} from './planetGeometry.worker';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { markLoading } from '@/global/utils/loadingMetrics';

let workerResult: Promise<PlanetGeometryCompleteResponse> | null = null;

/**
 * 지형 Worker 실행. three를 불러오지 않으므로 Entry에서도 메인 스레드 부담 없이 미리 시작할 수 있다.
 * 결과는 Canvas 진입 시 수화될 때까지 보관하고, 실패하면 다음 호출에서 다시 시작한다.
 */
export function runPlanetGeometryWorker(): Promise<PlanetGeometryCompleteResponse> {
  workerResult ??= new Promise<PlanetGeometryCompleteResponse>((resolve, reject) => {
    markLoading('geometry-start');
    const worker = new Worker(new URL('./planetGeometry.worker.ts', import.meta.url), { type: 'module' });
    const fail = (error: Error) => {
      worker.terminate();
      workerResult = null;
      reject(error);
    };

    worker.onmessage = (event: MessageEvent<PlanetGeometryWorkerResponse>) => {
      const response = event.data;
      if (response.type === 'progress') {
        useLoadingStore.getState().setGeometryStage(response.stage);
        useLoadingStore.getState().setGeometryProgress(response.progress);
        return;
      }
      if (response.type === 'error') {
        fail(new Error(response.error));
        return;
      }
      markLoading('geometry-worker-done', { geometry: response.source });
      // 결과 버퍼는 이미 메인 스레드로 이전됐으므로 수화 전에 Worker를 종료해도 된다
      worker.terminate();
      resolve(response);
    };

    worker.onerror = (event) => {
      fail(new Error(event.message || '행성 지오메트리 Worker 실행 실패'));
    };

    worker.postMessage({ type: 'build' });
  });
  return workerResult;
}
