import { snowSnapshotDiff } from './snowSnapshotDiff';
import * as THREE from 'three';
import { getChunkCorners } from '@/features/planet/snow/geometry/IndexedIcosahedron';
import { SnowChunkStore, SNOW_CHUNK_RES } from '@/features/planet/snow/depth/SnowChunkStore';
import { SnowDepthField } from '@/features/planet/snow/depth/SnowDepthField';
import type { SnowTrailSyncPayload } from './types';
import { SNOW_ALGORITHM_VERSION } from './snowProtocol';
export { SNOW_ALGORITHM_VERSION } from './snowProtocol';

export interface SnowTrailApplied extends SnowTrailSyncPayload {
  revisions: Record<string, number>;
}

export interface SnowRestoreApplied {
  id: string;
  areas: Array<{ center: { x: number; y: number; z: number }; radius: number }>;
  revisions: Record<string, number>;
}

export interface SnowChunkSnapshot {
  chunkId: number;
  revision: number;
  algorithmVersion: number;
  allSnow?: boolean;
  encoding?: string;
  data?: string;
  partIndex?: number;
  partCount?: number;
}

const CHUNK_BYTES = SNOW_CHUNK_RES * SNOW_CHUNK_RES;
const chunkBounds = Array.from({ length: 20 }, (_, chunkId) => {
  const corners = getChunkCorners(chunkId).map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const center = corners.reduce((sum, corner) => sum.add(corner), new THREE.Vector3()).normalize();
  return { center, radius: Math.max(...corners.map(corner => center.angleTo(corner))) };
});

export function selectSnowChunks(position: readonly number[]): number[] {
  const direction = new THREE.Vector3(position[0], position[1], position[2]);
  if (direction.lengthSq() < 1) return [];
  direction.normalize();
  const reach = SnowDepthField.config.orthoHalfSize / 500 + 0.12;
  return chunkBounds.map(({ center, radius }, id) => ({
    id, distance: center.angleTo(direction), radius,
  })).filter(({ distance, radius }) => distance <= radius + reach)
    .sort((a, b) => a.distance - b.distance)
    .map(({ id }) => id);
}

export class SnowSyncController {
  private readonly requestSnapshot: (chunkIds: number[]) => void;
  private readonly revisions = new Map<number, number>();
  private readonly requiredRevisions = new Map<number, number>();
  private readonly pendingLocal = new Map<string, { trail: SnowTrailSyncPayload; sentAt: number }>();
  private readonly snapshotRequested = new Set<number>();
  private readonly snapshotParts = new Map<string, { parts: string[]; received: number }>();
  private selected: number[] = [];
  private refreshQueued = false;
  private readonly refreshChunks = new Set<number>();
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private epoch = 0;
  private lastRejectResyncAt = -Infinity;
  private lastRejectLogAt = -Infinity;
  private lastRejectReason = '';
  private lastUnconfirmedLogAt = -Infinity;
  private lastEmptyRevisionLogAt = -Infinity;

  constructor(requestSnapshot: (chunkIds: number[]) => void) {
    this.requestSnapshot = requestSnapshot;
  }

  reset(): void {
    this.epoch++;
    if (this.refreshTimer !== null) clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
    this.revisions.clear();
    this.requiredRevisions.clear();
    this.pendingLocal.clear();
    this.snapshotRequested.clear();
    this.snapshotParts.clear();
    this.selected = [];
    this.refreshQueued = false;
    this.refreshChunks.clear();
    this.lastRejectResyncAt = -Infinity;
    this.lastRejectLogAt = -Infinity;
    this.lastRejectReason = '';
    this.lastUnconfirmedLogAt = -Infinity;
    this.lastEmptyRevisionLogAt = -Infinity;
  }

  trackLocal(trail: SnowTrailSyncPayload): void {
    this.pendingLocal.set(trail.id, { trail, sentAt: performance.now() });
    if (this.pendingLocal.size > 128) {
      this.pendingLocal.delete(this.pendingLocal.keys().next().value!);
    }
  }

  auditPending(): void {
    const now = performance.now();
    if (now - this.lastUnconfirmedLogAt < 5000) return;
    for (const { trail, sentAt } of this.pendingLocal.values()) {
      if (now - sentAt < 3000) continue;
      this.lastUnconfirmedLogAt = now;
      console.warn('[Snow] trail unconfirmed', { id: trail.id, radius: trail.radius,
        pending: this.pendingLocal.size });
      return;
    }
  }

  setSelected(ids: number[]): void {
    this.selected = ids;
    for (const id of this.snapshotRequested) {
      if (!ids.includes(id)) this.snapshotRequested.delete(id);
    }
    for (const key of this.snapshotParts.keys()) {
      if (!ids.includes(Number(key.split(':')[0]))) this.snapshotParts.delete(key);
    }
  }

  reject(id: string, reason?: string): void {
    const trail = this.pendingLocal.get(id)?.trail;
    this.pendingLocal.delete(id);
    const now = performance.now();
    if (reason !== this.lastRejectReason || now - this.lastRejectLogAt >= 5000) {
      this.lastRejectLogAt = now;
      this.lastRejectReason = reason ?? '';
      console.warn('[Snow] trail rejected', { reason, radius: trail?.radius, id });
    }
    if (now - this.lastRejectResyncAt < 1000) return;
    const needed = this.selected.filter(chunkId => !this.snapshotRequested.has(chunkId));
    if (needed.length === 0) return;
    this.lastRejectResyncAt = now;
    needed.forEach(chunkId => this.snapshotRequested.add(chunkId));
    this.requestSnapshot(needed);
  }

  applyTrail(trail: SnowTrailApplied, isMine: boolean): void {
    if (isMine) this.pendingLocal.delete(trail.id);
    if (isMine && Object.keys(trail.revisions).length === 0
      && performance.now() - this.lastEmptyRevisionLogAt >= 5000) {
      this.lastEmptyRevisionLogAt = performance.now();
      console.warn('[Snow] trail applied without chunk changes', { id: trail.id, radius: trail.radius });
    }
    const affected = Object.entries(trail.revisions)
      .map(([key, value]) => [Number(key), value] as const)
      .filter(([id, revision]) => this.selected.includes(id) && Number.isSafeInteger(revision));
    if (affected.length === 0) return;
    const gaps = affected.filter(([id, revision]) => {
      const previous = this.revisions.get(id);
      return previous === undefined || revision > previous + 1;
    }).map(([id]) => id);
    if (gaps.length) {
      for (const [id, revision] of affected) {
        this.requiredRevisions.set(id,
          Math.max(revision, this.requiredRevisions.get(id) ?? -1));
      }
      const needed = affected.map(([id]) => id).filter(id => !this.snapshotRequested.has(id));
      needed.forEach(id => this.snapshotRequested.add(id));
      if (needed.length) this.requestSnapshot(needed);
      return;
    }
    if (affected.every(([id, revision]) => revision <= (this.revisions.get(id) ?? -1))) return;
    if (!isMine) {
      const from = new THREE.Vector3(trail.from.x, trail.from.y, trail.from.z);
      const to = new THREE.Vector3(trail.to.x, trail.to.y, trail.to.z);
      SnowDepthField.stampTrail(from, to, trail.radius);
    }
    for (const [id, revision] of affected) {
      if (revision > (this.revisions.get(id) ?? -1)) this.revisions.set(id, revision);
    }
  }

  applyRestore(restore: SnowRestoreApplied): void {
    const affected = Object.entries(restore.revisions)
      .map(([key, value]) => [Number(key), value] as const)
      .filter(([id, revision]) => this.selected.includes(id) && Number.isSafeInteger(revision));
    if (affected.length === 0) return;
    if (affected.some(([id, revision]) => {
      const previous = this.revisions.get(id);
      return previous === undefined || revision > previous + 1;
    })) {
      for (const [id, revision] of affected) {
        this.requiredRevisions.set(id,
          Math.max(revision, this.requiredRevisions.get(id) ?? -1));
      }
      const needed = affected.map(([id]) => id).filter(id => !this.snapshotRequested.has(id));
      needed.forEach(id => this.snapshotRequested.add(id));
      if (needed.length) this.requestSnapshot(needed);
      return;
    }
    if (affected.every(([id, revision]) => revision <= (this.revisions.get(id) ?? -1))) return;
    SnowDepthField.clearSnowAreas(restore.areas.map(({ center, radius }) => ({
      centerWorld: new THREE.Vector3(center.x, center.y, center.z), radius,
    })), false);
    for (const [id, revision] of affected) {
      if (revision > (this.revisions.get(id) ?? -1)) this.revisions.set(id, revision);
    }
  }

  async applySnapshot(snapshot: SnowChunkSnapshot): Promise<void> {
    const { chunkId, revision } = snapshot;
    if (!Number.isInteger(chunkId) || chunkId < 0 || chunkId >= 20
      || !Number.isSafeInteger(revision) || snapshot.algorithmVersion !== SNOW_ALGORITHM_VERSION
      || !this.selected.includes(chunkId)) return;
    if (snapshot.partCount !== undefined) {
      const { partIndex, partCount, data } = snapshot;
      if (!Number.isInteger(partIndex) || partIndex === undefined || partIndex < 0
        || !Number.isInteger(partCount) || partCount < 1 || partCount > 64
        || partIndex >= partCount || typeof data !== 'string') return;
      const key = `${chunkId}:${revision}`;
      let entry = this.snapshotParts.get(key);
      if (!entry || entry.parts.length !== partCount) {
        entry = { parts: new Array<string>(partCount), received: 0 };
        this.snapshotParts.set(key, entry);
      }
      if (entry.parts[partIndex] === undefined) entry.received++;
      entry.parts[partIndex] = data;
      if (entry.received !== partCount) return;
      this.snapshotParts.delete(key);
      snapshot = { ...snapshot, data: entry.parts.join(''), partCount: undefined, partIndex: undefined };
    }
    const epoch = this.epoch;
    let bytes: Uint8Array;
    if (snapshot.allSnow) {
      bytes = new Uint8Array(CHUNK_BYTES);
      bytes.fill(255);
    } else if (snapshot.encoding === 'gzip-base64' && snapshot.data) {
      const compressed = Uint8Array.from(atob(snapshot.data), char => char.charCodeAt(0));
      const decompressed = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
      bytes = new Uint8Array(await new Response(decompressed).arrayBuffer());
    } else return;
    if (epoch !== this.epoch || bytes.length !== CHUNK_BYTES
      || !this.selected.includes(chunkId)) return;
    if (revision < (this.requiredRevisions.get(chunkId) ?? -1)) {
      this.snapshotRequested.add(chunkId);
      this.requestSnapshot([chunkId]);
      return;
    }
    if (revision < (this.revisions.get(chunkId) ?? -1)) {
      return;
    }
    const current = SnowChunkStore.getChunk(chunkId);
    const changed = await snowSnapshotDiff(current, bytes, () => SnowChunkStore.revision, () => epoch !== this.epoch);
    if (changed === null || epoch !== this.epoch || !this.selected.includes(chunkId)
      || revision < (this.requiredRevisions.get(chunkId) ?? -1) || revision < (this.revisions.get(chunkId) ?? -1)) return;
    if (changed) SnowChunkStore.setChunk(chunkId, bytes);
    for (const key of this.snapshotParts.keys()) {
      if (key.startsWith(`${chunkId}:`)) this.snapshotParts.delete(key);
    }
    this.revisions.set(chunkId, revision);
    this.requiredRevisions.delete(chunkId);
    this.snapshotRequested.delete(chunkId);
    if (changed) for (const { trail } of this.pendingLocal.values()) {
      SnowChunkStore.stampLine(
        trail.from.x, trail.from.y, trail.from.z,
        trail.to.x, trail.to.y, trail.to.z, trail.radius,
        SnowDepthField.config.trailSubdivisionRatio,
        SnowDepthField.config.brushHardness,
      );
    }
    if (changed) this.refreshChunks.add(chunkId);
    if (changed && !this.refreshQueued) {
      this.refreshQueued = true;
      this.refreshTimer = setTimeout(() => {
        this.refreshTimer = null;
        this.refreshQueued = false;
        const chunks = [...this.refreshChunks]; this.refreshChunks.clear();
        if (epoch === this.epoch) SnowDepthField.refreshWorld(chunks);
      }, 50);
    }
  }
}
