import * as THREE from 'three';
import Geometry from './Geometry';
import type {
  GeometryChunkPayload,
  PlanetGeometryCompleteResponse,
} from './planetGeometry.worker';
import { runPlanetGeometryWorker } from './planetGeometryWorkerRun';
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

/** Suspense용 읽기. 준비 전이면 진행 중인 작업을 던져 기다리게 한다. */
export function readPlanetGeometry(): void {
  if (resourceState.status === 'complete') {
    return;
  }
  if (resourceState.status === 'error') throw resourceState.error;
  if (resourceState.status === 'pending') throw resourceState.promise;

  const promise = loadPlanetGeometry();
  resourceState = { status: 'pending', promise };
  throw promise;
}

async function loadPlanetGeometry(): Promise<void> {
  try {
    // Entry에서 미리 시작한 Worker가 있으면 그 결과를 이어받아 수화만 한다
    const response = await runPlanetGeometryWorker();
    await hydratePlanetGeometry(response);
    markLoading('geometry-hydrated');
    resourceState = { status: 'complete' };
  } catch (error: unknown) {
    const resolvedError = error instanceof Error ? error : new Error(String(error));
    resourceState = { status: 'error', error: resolvedError };
    throw resolvedError;
  }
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
