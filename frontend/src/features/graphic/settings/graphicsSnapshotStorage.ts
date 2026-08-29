import { GRAPHICS_SNAPSHOTS } from './snapshots';
import { parseGraphicsSnapshots } from './validateGraphicsSettings';
import type { GraphicsSnapshots } from './types';

const STORAGE_KEY = 'planet.graphics.snapshots.v1';
type SnapshotStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function serializeGraphicsSnapshots(snapshots: GraphicsSnapshots): string {
  return JSON.stringify({ schemaVersion: 1, snapshots }, null, 2);
}

export function loadGraphicsSnapshots(storage: SnapshotStorage) {
  try {
    const json = storage.getItem(STORAGE_KEY);
    return { snapshots: json ? parseGraphicsSnapshots(json) : structuredClone(GRAPHICS_SNAPSHOTS), message: '' };
  } catch {
    return { snapshots: structuredClone(GRAPHICS_SNAPSHOTS), message: '저장된 snapshot을 읽지 못해 기본값 사용' };
  }
}

export function saveGraphicsSnapshots(storage: SnapshotStorage, snapshots: GraphicsSnapshots): string {
  try {
    storage.setItem(STORAGE_KEY, serializeGraphicsSnapshots(snapshots));
    return 'snapshot 저장 완료';
  } catch {
    return '브라우저 저장 실패: 이번 실행의 메모리에만 보관';
  }
}
