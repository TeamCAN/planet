import { BufferAttribute, BufferGeometry } from 'three';
import { BIOME_WEIGHTS_ATTRIBUTE } from '@/features/biome';
import { yieldToLoadingTask } from '@/global/utils/loadingScheduler';

const cache = new WeakMap<BufferGeometry, BufferGeometry | null>();

export function getPreparedIcePlate(source: BufferGeometry): BufferGeometry | null | undefined {
  return cache.get(source);
}

export async function prepareIcePlates(sources: readonly BufferGeometry[], signal: AbortSignal): Promise<(BufferGeometry | null)[]> {
  const worker = new Worker(new URL('./icePlate.worker.ts', import.meta.url), { type: 'module' });
  const abort = () => worker.terminate();
  signal.addEventListener('abort', abort, { once: true });
  try {
    const results: (BufferGeometry | null)[] = [];
    for (const source of sources) {
      if (signal.aborted) throw new Error('Ice preparation cancelled');
      if (cache.has(source)) { results.push(cache.get(source) ?? null); continue; }
      const position = source.getAttribute('position');
      const weights = source.getAttribute(BIOME_WEIGHTS_ATTRIBUTE);
      if (!position || !weights) { cache.set(source, null); results.push(null); continue; }
      const geometry = await new Promise<BufferGeometry | null>((resolve, reject) => {
        const onAbort = () => reject(new Error('Ice preparation cancelled'));
        signal.addEventListener('abort', onAbort, { once: true });
        const cleanup = () => signal.removeEventListener('abort', onAbort);
        worker.onerror = (event) => { cleanup(); reject(new Error(event.message)); };
        worker.onmessage = (event: MessageEvent<{ error?: string; position?: Float32Array; color?: Float32Array; normal?: Float32Array }>) => {
          cleanup();
          const data = event.data;
          if (data.error) { reject(new Error(data.error)); return; }
          if (!data.position) { resolve(null); return; }
          const result = new BufferGeometry();
          result.setAttribute('position', new BufferAttribute(data.position, 3));
          if (data.color) result.setAttribute('color', new BufferAttribute(data.color, 3));
          if (data.normal) result.setAttribute('normal', new BufferAttribute(data.normal, 3));
          result.computeBoundingSphere();
          resolve(result);
        };
        // 원본 지형 버퍼를 유지하고 청크 하나씩 Worker에 복사
        worker.postMessage({ position: position.array, weights: weights.array, itemSize: weights.itemSize });
      });
      cache.set(source, geometry);
      results.push(geometry);
      await yieldToLoadingTask();
    }
    return results;
  } finally {
    signal.removeEventListener('abort', abort);
    worker.terminate();
  }
}
