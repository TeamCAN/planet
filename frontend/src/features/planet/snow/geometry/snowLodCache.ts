import type { SnowShellSubchunkPayload } from './SnowGeometry';

export interface CachedSnowSubchunk { key: string; payload: SnowShellSubchunkPayload }

function openCache(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('planet-snow-lod-cache', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('lods');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readSnowLodCache(key: string): Promise<CachedSnowSubchunk[] | null> {
  if (typeof indexedDB === 'undefined') return null;
  let database: IDBDatabase | undefined;
  try {
    database = await openCache();
    const result = await new Promise<unknown>((resolve, reject) => {
      const request = database!.transaction('lods').objectStore('lods').get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (!Array.isArray(result) || !result.every((item: CachedSnowSubchunk) => {
      const payload = item?.payload;
      return typeof item?.key === 'string' && payload?.position instanceof Float32Array
        && payload.normal instanceof Float32Array && payload.normal.length === payload.position.length
        && payload.aSnowable instanceof Float32Array && payload.aSnowable.length * 3 === payload.position.length
        && (payload.index instanceof Uint16Array || payload.index instanceof Uint32Array)
        && payload.boundingSphere?.center.length === 3 && Number.isFinite(payload.boundingSphere.radius);
    })) return null;
    return result;
  } catch { return null; }
  finally { database?.close(); }
}

export async function writeSnowLodCache(key: string, chunks: CachedSnowSubchunk[]): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  let database: IDBDatabase | undefined;
  try {
    database = await openCache();
    await new Promise<void>((resolve, reject) => {
      const transaction = database!.transaction('lods', 'readwrite');
      transaction.objectStore('lods').put(chunks, key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } catch { /* 저장 실패 시 메모리 캐시와 Worker 결과 사용 */ }
  finally { database?.close(); }
}
