export type ColliderPosition = readonly [number, number, number];

export interface StreamedCollider<T> {
  readonly id?: string;
  readonly position: ColliderPosition;
  readonly radius: number;
  readonly create: () => T;
}

export const OBJECT_COLLIDER_LOAD_DISTANCE = 140;
export const OBJECT_COLLIDER_RELEASE_DISTANCE = 200;
export const OBJECT_COLLIDER_FRAME_LIMIT = 8;
export const OBJECT_COLLIDER_FRAME_BUDGET_MS = 2;
const CELL_SIZE = 64;
const QUERY_MARGIN = 16;
const MAX_ITEM_CELLS = 512;
export const OBJECT_COLLIDER_SEARCH_LIMIT = 512;

function distance(item: StreamedCollider<unknown>, anchor: ColliderPosition): number {
  return Math.hypot(item.position[0] - anchor[0], item.position[1] - anchor[1], item.position[2] - anchor[2]) - item.radius;
}

export class ObjectColliderStream<T> {
  private entries = new Map<StreamedCollider<T>, T | null>();
  private active = new Map<StreamedCollider<T>, T>();
  private cells = new Map<string, Set<StreamedCollider<T>>>();
  private membership = new Map<StreamedCollider<T>, string[]>();
  private oversized = new Set<StreamedCollider<T>>();
  private itemsById = new Map<string, Set<StreamedCollider<T>>>();
  private suppressedIds = new Set<string>();
  private candidates = new Set<StreamedCollider<T>>();
  private unloadedCandidates = new Set<StreamedCollider<T>>();
  private queryAnchor: ColliderPosition | null = null;
  private lastAnchor: ColliderPosition | null = null;
  private additionalAnchors: readonly ColliderPosition[] = [];
  private queryAdditionalAnchors: readonly ColliderPosition[] = [];
  private dirty = true;
  private settled = false;
  private work: Iterator<StreamedCollider<T> | undefined> | null = null;
  private pending: { item: StreamedCollider<T>; distance: number }[] = [];
  private workAnchor: ColliderPosition | null = null;
  private removalWork: IterableIterator<[StreamedCollider<T>, T]> | null = null;
  private remove: (collider: T) => void;
  readonly stats = { searches: 0, candidates: 0, active: 0, scanned: 0, releaseScanned: 0 };

  constructor(remove: (collider: T) => void) { this.remove = remove; }
  get size(): number { return this.entries.size; }

  register(items: readonly StreamedCollider<T>[]): () => void {
    for (const item of items) {
      this.entries.set(item, null);
      const min = item.position.map(value => Math.floor((value - item.radius) / CELL_SIZE));
      const max = item.position.map(value => Math.floor((value + item.radius) / CELL_SIZE));
      const keys: string[] = [];
      if ((max[0] - min[0] + 1) * (max[1] - min[1] + 1) * (max[2] - min[2] + 1) > MAX_ITEM_CELLS) {
        this.oversized.add(item);
      } else {
        for (let x = min[0]; x <= max[0]; x++) for (let y = min[1]; y <= max[1]; y++) for (let z = min[2]; z <= max[2]; z++) {
          const key = `${x},${y},${z}`;
          let cell = this.cells.get(key);
          if (!cell) { cell = new Set(); this.cells.set(key, cell); }
          cell.add(item);
          keys.push(key);
        }
      }
      this.membership.set(item, keys);
      if (item.id == null) continue;
      const sameId = this.itemsById.get(item.id);
      if (sameId) sameId.add(item);
      else this.itemsById.set(item.id, new Set([item]));
    }
    this.dirty = true;
    return () => {
      for (const item of items) {
        const collider = this.active.get(item);
        if (collider != null) this.remove(collider);
        this.active.delete(item);
        this.entries.delete(item);
        this.candidates.delete(item);
        this.unloadedCandidates.delete(item);
        this.oversized.delete(item);
        for (const key of this.membership.get(item) ?? []) {
          const cell = this.cells.get(key);
          cell?.delete(item);
          if (cell?.size === 0) this.cells.delete(key);
        }
        this.membership.delete(item);
        if (item.id == null) continue;
        const sameId = this.itemsById.get(item.id);
        sameId?.delete(item);
        if (sameId?.size === 0) this.itemsById.delete(item.id);
      }
      this.dirty = true;
      this.stats.active = this.active.size;
    };
  }

  setSuppressed(id: string, suppressed: boolean): void {
    if (this.suppressedIds.has(id) === suppressed) return;
    this.dirty = true;
    if (!suppressed) { this.suppressedIds.delete(id); return; }
    this.suppressedIds.add(id);
    for (const item of this.itemsById.get(id) ?? []) {
      const collider = this.active.get(item);
      if (collider == null) continue;
      this.remove(collider);
      this.active.delete(item);
      this.entries.set(item, null);
    }
    this.stats.active = this.active.size;
  }

  getBounds(id: string): { position: ColliderPosition; radius: number } | undefined {
    const item = this.itemsById.get(id)?.values().next().value;
    return item ? { position: item.position, radius: item.radius } : undefined;
  }

  private *search(anchor: ColliderPosition): Generator<StreamedCollider<T> | undefined> {
    const range = OBJECT_COLLIDER_LOAD_DISTANCE + QUERY_MARGIN;
    for (const center of [anchor, ...this.additionalAnchors]) {
    const min = center.map(value => Math.floor((value - range) / CELL_SIZE));
    const max = center.map(value => Math.floor((value + range) / CELL_SIZE));
    for (let x = min[0]; x <= max[0]; x++) for (let y = min[1]; y <= max[1]; y++) for (let z = min[2]; z <= max[2]; z++) {
      yield undefined;
      for (const item of this.cells.get(`${x},${y},${z}`) ?? []) {
        if (this.candidates.has(item)) { yield undefined; continue; }
        this.candidates.add(item);
        yield item;
      }
    }
    }
    for (const item of this.oversized) { this.candidates.add(item); yield item; }
  }

  private pushPending(item: StreamedCollider<T>, distance: number): void {
    const value = { item, distance };
    let i = this.pending.length;
    this.pending.push(value);
    while (i > 0) {
      const parent = (i - 1) >>> 1;
      if (this.pending[parent].distance <= distance) break;
      this.pending[i] = this.pending[parent]; i = parent;
    }
    this.pending[i] = value;
  }

  private popPending(): StreamedCollider<T> {
    const first = this.pending[0];
    const tail = this.pending.pop()!;
    if (this.pending.length) {
      let i = 0;
      while (i * 2 + 1 < this.pending.length) {
        let child = i * 2 + 1;
        if (child + 1 < this.pending.length && this.pending[child + 1].distance < this.pending[child].distance) child++;
        if (tail.distance <= this.pending[child].distance) break;
        this.pending[i] = this.pending[child]; i = child;
      }
      this.pending[i] = tail;
    }
    return first.item;
  }

  private distance(item: StreamedCollider<T>, anchor: ColliderPosition): number {
    let closest = distance(item, anchor);
    for (const other of this.additionalAnchors) closest = Math.min(closest, distance(item, other));
    return closest;
  }

  update(anchor: ColliderPosition, now = () => performance.now(), additionalAnchors: readonly ColliderPosition[] = []): boolean {
    const additionalMoved = additionalAnchors.length !== this.additionalAnchors.length || additionalAnchors.some((point, i) =>
      point.some((value, axis) => value !== this.additionalAnchors[i][axis]));
    const additionalSearch = additionalAnchors.length !== this.queryAdditionalAnchors.length || additionalAnchors.some((point, i) =>
      Math.hypot(...point.map((value, axis) => value - this.queryAdditionalAnchors[i][axis])) >= QUERY_MARGIN);
    this.additionalAnchors = additionalAnchors.map(point => [...point]);
    this.stats.scanned = 0;
    this.stats.releaseScanned = 0;
    const sameAnchor = !additionalMoved && this.lastAnchor != null && anchor.every((value, i) => value === this.lastAnchor![i]);
    if (sameAnchor && !this.dirty && this.settled) return true;
    const startedAt = now();
    const search = additionalSearch || this.dirty || !this.queryAnchor || Math.hypot(
      anchor[0] - this.queryAnchor[0], anchor[1] - this.queryAnchor[1], anchor[2] - this.queryAnchor[2],
    ) >= QUERY_MARGIN;
    if (search) {
      this.candidates.clear();
      this.unloadedCandidates.clear();
      this.queryAnchor = [...anchor];
      this.queryAdditionalAnchors = this.additionalAnchors.map(point => [...point]);
      this.work = this.search(this.queryAnchor);
      this.workAnchor = [...anchor];
      this.pending = [];
      this.stats.searches++;
      this.dirty = false;
    } else if (!this.work && !sameAnchor) {
      this.work = this.unloadedCandidates.values();
      this.workAnchor = [...anchor];
      this.pending = [];
    }
    this.lastAnchor = [...anchor];
    while (this.work && this.stats.scanned < OBJECT_COLLIDER_SEARCH_LIMIT) {
      if (this.stats.scanned > 0 && now() - startedAt >= OBJECT_COLLIDER_FRAME_BUDGET_MS) break;
      const next = this.work.next();
      if (next.done) { this.work = null; break; }
      this.stats.scanned++;
      const item = next.value;
      if (!item || this.active.has(item) || !this.entries.has(item) || (item.id != null && this.suppressedIds.has(item.id))) continue;
      this.unloadedCandidates.add(item);
      const itemDistance = this.distance(item, this.workAnchor!);
      if (itemDistance <= OBJECT_COLLIDER_LOAD_DISTANCE + QUERY_MARGIN) this.pushPending(item, itemDistance);
    }
    this.stats.candidates = this.candidates.size;
    let operations = 0;
    let checked = 0;
    if (!this.work) while (this.pending.length) {
      if (checked >= OBJECT_COLLIDER_SEARCH_LIMIT || (checked > 0 && now() - startedAt >= OBJECT_COLLIDER_FRAME_BUDGET_MS)) break;
      checked++;
      if (operations >= OBJECT_COLLIDER_FRAME_LIMIT || (operations > 0 && now() - startedAt >= OBJECT_COLLIDER_FRAME_BUDGET_MS)) break;
      const item = this.popPending();
      if (!this.entries.has(item) || this.active.has(item) || (item.id != null && this.suppressedIds.has(item.id)) || this.distance(item, anchor) > OBJECT_COLLIDER_LOAD_DISTANCE) continue;
      const collider = item.create();
      this.entries.set(item, collider);
      this.active.set(item, collider);
      this.unloadedCandidates.delete(item);
      operations++;
    }
    this.removalWork ??= this.active.entries();
    while (this.removalWork && this.stats.releaseScanned < OBJECT_COLLIDER_SEARCH_LIMIT) {
      if (operations >= OBJECT_COLLIDER_FRAME_LIMIT || (this.stats.releaseScanned > 0 && now() - startedAt >= OBJECT_COLLIDER_FRAME_BUDGET_MS)) break;
      const next = this.removalWork.next();
      if (next.done) { this.removalWork = null; break; }
      this.stats.releaseScanned++;
      const [item, collider] = next.value;
      if (!this.active.has(item)) continue;
      if (this.distance(item, anchor) <= OBJECT_COLLIDER_RELEASE_DISTANCE) continue;
      this.remove(collider);
      this.active.delete(item);
      if (this.candidates.has(item)) this.unloadedCandidates.add(item);
      this.entries.set(item, null);
      operations++;
    }
    const ready = !this.work && this.pending.length === 0;
    this.settled = ready && !this.removalWork;
    this.stats.active = this.active.size;
    return ready;
  }
}
