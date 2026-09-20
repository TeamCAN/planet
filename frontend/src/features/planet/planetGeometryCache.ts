import { planetSettings } from './constants';
import type { PlanetGeometryCompleteResponse } from './planetGeometry.worker';

const DATABASE_NAME = 'planet-geometry-cache';
const DATABASE_VERSION = 1;
const STORE_NAME = 'geometry';
const CACHE_SCHEMA_VERSION = 5;

const CACHE_KEY = [
  'snowy-planet',
  CACHE_SCHEMA_VERSION,
  planetSettings.detail,
  planetSettings.radius,
  planetSettings.baseNoiseScale,
  planetSettings.baseNoiseAmplitude,
  planetSettings.seaLevel,
  planetSettings.underwaterDepthScale,
  planetSettings.mountainScaleFactor,
  planetSettings.mountainHeight,
  planetSettings.vertexJitter,
].join(':');

interface CachedPlanetGeometry {
  key: string;
  payload: PlanetGeometryCompleteResponse;
}

export async function readCachedPlanetGeometry(): Promise<PlanetGeometryCompleteResponse | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const database = await openDatabase();
    const cached = await requestResult<CachedPlanetGeometry | undefined>(
      database.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(CACHE_KEY),
    );
    database.close();
    return cached?.key === CACHE_KEY && isValidPayload(cached.payload) ? cached.payload : null;
  } catch {
    return null;
  }
}

export async function writeCachedPlanetGeometry(
  payload: PlanetGeometryCompleteResponse,
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const database = await openDatabase();
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).put({ key: CACHE_KEY, payload } satisfies CachedPlanetGeometry);
    await transactionComplete(transaction);
    database.close();
  } catch {
    // 저장 공간 부족이나 비공개 모드에서는 메모리 생성 결과로 계속 진행
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function isValidPayload(
  payload: PlanetGeometryCompleteResponse | undefined,
): payload is PlanetGeometryCompleteResponse {
  return Boolean(
    payload
      && payload.type === 'complete'
      && payload.terrain.length > 0
      && payload.colliderTiles.length > 0
      && payload.bounceMap.faces.length > 0
      && Array.isArray(payload.itemPlacements),
  );
}
