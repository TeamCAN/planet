import { useLayoutEffect, type ReactNode } from 'react';
import * as THREE from 'three';
import Geometry from './Geometry';
import type {
  GeometryChunkPayload,
  PlanetGeometryCompleteResponse,
  PlanetGeometryWorkerResponse,
} from './planetGeometry.worker';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { updatePlanetBounceTexture } from '@/features/graphic/planetBounceTexture';
import { hydratePlanetObjectPlacements } from './objects/proceduralPlacement';
import { yieldToLoadingTask } from '@/global/utils/loadingScheduler';
import { markLoading } from '@/global/utils/loadingMetrics';

const HYDRATION_BUDGET_MS = 4;

type ResourceState =
  | { status: 'idle' }
  | { status: 'pending'; promise: Promise<void> }
  | { status: 'complete' }
  | { status: 'error'; error: Error };

// 첫 Canvas 진입 시 로딩하고 이후 진입에서는 완료 상태·지형 캐시 재사용
let resourceState: ResourceState = { status: 'idle' };

export default function PlanetGeometryBoundary({ children }: { children: ReactNode }) {
  readPlanetGeometry();
  useLayoutEffect(() => {
    const loading = useLoadingStore.getState();
    loading.setGeometryStage('loading-cache');
    loading.setGeometryProgress(100);
  }, []);
  return children;
}

function readPlanetGeometry(): void {
  if (resourceState.status === 'complete') {
    return;
  }
  if (resourceState.status === 'error') throw resourceState.error;
  if (resourceState.status === 'pending') throw resourceState.promise;

  const promise = loadPlanetGeometry();
  resourceState = { status: 'pending', promise };
  throw promise;
}

function loadPlanetGeometry(): Promise<void> {
  return new Promise((resolve, reject) => {
    markLoading('geometry-start');
    const worker = new Worker(new URL('./planetGeometry.worker.ts', import.meta.url), { type: 'module' });

    worker.onmessage = (event: MessageEvent<PlanetGeometryWorkerResponse>) => {
      const response = event.data;
      if (response.type === 'progress') {
        useLoadingStore.getState().setGeometryStage(response.stage);
        useLoadingStore.getState().setGeometryProgress(response.progress);
        return;
      }
      if (response.type === 'error') {
        const error = new Error(response.error);
        resourceState = { status: 'error', error };
        worker.terminate();
        reject(error);
        return;
      }

      markLoading('geometry-worker-done', { geometry: response.source });
      void hydratePlanetGeometry(response).then(() => {
        markLoading('geometry-hydrated');
        resourceState = { status: 'complete' };
        worker.terminate();
        resolve();
      }).catch((error: unknown) => {
        const resolvedError = error instanceof Error ? error : new Error(String(error));
        resourceState = { status: 'error', error: resolvedError };
        worker.terminate();
        reject(resolvedError);
      });
    };

    worker.onerror = (event) => {
      const error = new Error(event.message || '행성 지오메트리 Worker 실행 실패');
      resourceState = { status: 'error', error };
      worker.terminate();
      reject(error);
    };

    worker.postMessage({ type: 'build' });
  });
}

async function hydratePlanetGeometry(response: PlanetGeometryCompleteResponse): Promise<void> {
  const loadingStore = useLoadingStore.getState();
  loadingStore.setGeometryStage(response.source === 'cache' ? 'loading-cache' : 'generating');
  const payloads = [...response.terrain, ...response.water];
  const geometries: THREE.BufferGeometry[] = [];
  const startProgress = response.source === 'cache' ? 0 : 90;
  let batchStartedAt = performance.now();

  for (let index = 0; index < payloads.length; index += 1) {
    geometries.push(deserializeGeometry(payloads[index]));
    loadingStore.setGeometryProgress(
      startProgress + (index + 1) / payloads.length * (100 - startProgress),
    );
    if (performance.now() - batchStartedAt >= HYDRATION_BUDGET_MS) {
      await yieldToLoadingTask();
      batchStartedAt = performance.now();
    }
  }

  const terrain = geometries.slice(0, response.terrain.length);
  const water = geometries.slice(response.terrain.length);
  Geometry.hydrate(terrain, water, response.bounceMap, response.colliderTiles);
  hydratePlanetObjectPlacements(response.placementCacheKey, response.placements);
  hydratePlanetObjectPlacements(response.itemPlacementCacheKey, response.itemPlacements);
  updatePlanetBounceTexture(response.bounceMap);
  useLoadingStore.getState().setGeometryProgress(100);
}

function deserializeGeometry(payload: GeometryChunkPayload): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  for (const attribute of payload.attributes) {
    geometry.setAttribute(
      attribute.name,
      new THREE.BufferAttribute(attribute.array, attribute.itemSize, attribute.normalized),
    );
  }
  geometry.computeBoundingSphere();
  return geometry;
}
