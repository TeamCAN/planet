import { type ReactNode } from 'react';
import * as THREE from 'three';
import Geometry from './Geometry';
import type {
  GeometryChunkPayload,
  PlanetGeometryWorkerResponse,
} from './planetGeometry.worker';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { updatePlanetBounceTexture } from '@/features/graphic/planetBounceTexture';

type ResourceState =
  | { status: 'idle' }
  | { status: 'pending'; promise: Promise<void> }
  | { status: 'complete' }
  | { status: 'error'; error: Error };

let resourceState: ResourceState = { status: 'idle' };

export default function PlanetGeometryBoundary({ children }: { children: ReactNode }) {
  readPlanetGeometry();
  return children;
}

function readPlanetGeometry(): void {
  if (resourceState.status === 'complete') return;
  if (resourceState.status === 'error') throw resourceState.error;
  if (resourceState.status === 'pending') throw resourceState.promise;

  const promise = loadPlanetGeometry();
  resourceState = { status: 'pending', promise };
  throw promise;
}

function loadPlanetGeometry(): Promise<void> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./planetGeometry.worker.ts', import.meta.url), { type: 'module' });

    worker.onmessage = (event: MessageEvent<PlanetGeometryWorkerResponse>) => {
      const response = event.data;
      if (response.type === 'progress') {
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

      Geometry.hydrate(
        response.terrain.map(deserializeGeometry),
        response.water.map(deserializeGeometry),
        response.bounceMap,
      );
      updatePlanetBounceTexture(response.bounceMap);
      useLoadingStore.getState().setGeometryProgress(100);
      resourceState = { status: 'complete' };
      worker.terminate();
      resolve();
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
