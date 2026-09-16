import { getIcosphereSubchunkCoords } from './IndexedIcosahedron';
import { getSnowShellSubchunkCacheKey, isSnowShellSubchunkCached, putSnowShellSubchunkPayload } from './SnowGeometry';
import { snowShellSettings } from '../config/constants';
import type { SnowSubchunkWorkerRequest, SnowSubchunkWorkerResponse } from './snowSubchunk.worker';
import { readSnowLodCache, writeSnowLodCache, type CachedSnowSubchunk } from './snowLodCache';
import { planetSettings } from '../../constants';
import type { SnowShellSubchunkPayload } from './SnowGeometry';

interface Preparation { complete: boolean; promise: Promise<void>; error?: Error }
const preparations = new Map<string, Preparation>();
let worker: Worker | null = null;
let requestId = 0;
const pending = new Map<number, { resolve: (payload: SnowShellSubchunkPayload) => void; reject: (error: Error) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./snowSubchunk.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (event: MessageEvent<SnowSubchunkWorkerResponse>) => {
    const response = event.data;
    const task = pending.get(response.id);
    if (!task) return;
    pending.delete(response.id);
    if (!response.payload) { task.reject(new Error(response.error ?? '눈 지형 생성 실패')); return; }
    try { putSnowShellSubchunkPayload(response.key, response.payload); task.resolve(response.payload); }
    catch (error: unknown) { task.reject(error instanceof Error ? error : new Error(String(error))); }
  };
  worker.onerror = (event) => {
    const error = new Error(event.message || '눈 지형 Worker 실행 실패');
    pending.forEach((task) => task.reject(error));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

async function prepare(details: readonly number[], subdivisions: number): Promise<void> {
  for (const detail of details) {
    const config = { detail, ...snowShellSettings };
    const coords = getIcosphereSubchunkCoords(subdivisions);
    const descriptors = Array.from({ length: 20 }, (_, chunkId) => coords.map(({ subJ, subK }) => ({
      chunkId, subJ, subK, key: getSnowShellSubchunkCacheKey(config, chunkId, subdivisions, subJ, subK),
    }))).flat();
    if (descriptors.every(({ chunkId, subJ, subK }) => isSnowShellSubchunkCached(config, chunkId, subdivisions, subJ, subK))) continue;
    const cacheKey = `${descriptors[0].key}:${JSON.stringify(planetSettings)}`;
    const cached = await readSnowLodCache(cacheKey);
    if (cached?.length === descriptors.length && cached.every((chunk, index) => chunk.key === descriptors[index].key)) {
      cached.forEach(({ key, payload }) => putSnowShellSubchunkPayload(key, payload));
      continue;
    }
    const chunks: CachedSnowSubchunk[] = [];
    for (let chunkId = 0; chunkId < 20; chunkId++) {
      for (const { subJ, subK } of coords) {
        const id = ++requestId;
        const request: SnowSubchunkWorkerRequest = {
          id, config, chunkId, subdivisions, subJ, subK,
          key: getSnowShellSubchunkCacheKey(config, chunkId, subdivisions, subJ, subK),
          descriptorId: `${chunkId}:${subdivisions}:${subJ}:${subK}`,
        };
        const payload = await new Promise<SnowShellSubchunkPayload>((resolve, reject) => {
          pending.set(id, { resolve, reject });
          try { getWorker().postMessage(request); }
          catch (error: unknown) { pending.delete(id); reject(error); }
        });
        chunks.push({ key: request.key, payload });
      }
    }
    // 저장 완료를 기다리지 않고 다음 실행에서는 초기 생성 생략
    void writeSnowLodCache(cacheKey, chunks);
  }
}

export function readPreparedSnowLods(details: readonly number[], subdivisions: number): void {
  const key = `${details.join(',')}:${subdivisions}`;
  const existing = preparations.get(key);
  if (existing?.error) throw existing.error;
  if (existing?.complete) return;
  if (existing) throw existing.promise;
  const resource: Preparation = { complete: false, promise: Promise.resolve() };
  resource.promise = prepare(details, subdivisions).then(() => { resource.complete = true; }).catch((error: unknown) => {
    resource.error = error instanceof Error ? error : new Error(String(error));
    throw resource.error;
  });
  preparations.set(key, resource);
  throw resource.promise;
}
