export type ColliderPosition = readonly [number, number, number];

export interface StreamedCollider<T> {
  /** Stable placement id; lets breakable obstacles be suppressed by id. */
  readonly id?: string;
  readonly position: ColliderPosition;
  readonly radius: number;
  readonly create: () => T;
}

// At the current maximum dash speed (35 units/s), this provides four seconds
// of lead time. A wider release radius avoids churn near the load boundary.
export const OBJECT_COLLIDER_LOAD_DISTANCE = 140;
export const OBJECT_COLLIDER_RELEASE_DISTANCE = 200;
export const OBJECT_COLLIDER_FRAME_LIMIT = 8;
export const OBJECT_COLLIDER_FRAME_BUDGET_MS = 2;

export class ObjectColliderStream<T> {
  private entries = new Map<StreamedCollider<T>, T | null>();
  private itemsById = new Map<string, Set<StreamedCollider<T>>>();
  private suppressedIds = new Set<string>();
  private remove: (collider: T) => void;

  constructor(remove: (collider: T) => void) {
    this.remove = remove;
  }

  get size(): number {
    return this.entries.size;
  }

  register(items: readonly StreamedCollider<T>[]): () => void {
    for (const item of items) {
      this.entries.set(item, null);
      if (item.id == null) continue;
      const sameId = this.itemsById.get(item.id);
      if (sameId) sameId.add(item);
      else this.itemsById.set(item.id, new Set([item]));
    }
    return () => {
      for (const item of items) {
        const collider = this.entries.get(item);
        if (collider != null) this.remove(collider);
        this.entries.delete(item);
        if (item.id == null) continue;
        const sameId = this.itemsById.get(item.id);
        sameId?.delete(item);
        if (sameId?.size === 0) this.itemsById.delete(item.id);
      }
    };
  }

  /** Suppressed ids release their collider now and are skipped by later loads. */
  setSuppressed(id: string, suppressed: boolean): void {
    if (!suppressed) {
      this.suppressedIds.delete(id);
      return;
    }
    this.suppressedIds.add(id);
    for (const item of this.itemsById.get(id) ?? []) {
      const collider = this.entries.get(item);
      if (collider == null) continue;
      this.remove(collider);
      this.entries.set(item, null);
    }
  }

  getBounds(id: string): { position: ColliderPosition; radius: number } | undefined {
    const item = this.itemsById.get(id)?.values().next().value;
    return item ? { position: item.position, radius: item.radius } : undefined;
  }

  update(anchor: ColliderPosition, now = () => performance.now()): boolean {
    const startedAt = now();
    const pending: { item: StreamedCollider<T>; distance: number }[] = [];
    let operations = 0;
    for (const [item, collider] of this.entries) {
      if (item.id != null && this.suppressedIds.has(item.id)) continue;
      const distance = Math.hypot(
        item.position[0] - anchor[0],
        item.position[1] - anchor[1],
        item.position[2] - anchor[2],
      ) - item.radius;
      if (collider == null && distance <= OBJECT_COLLIDER_LOAD_DISTANCE) {
        pending.push({ item, distance });
      }
    }
    pending.sort((a, b) => a.distance - b.distance);
    for (const { item } of pending) {
      if (operations >= OBJECT_COLLIDER_FRAME_LIMIT
        || (operations > 0 && now() - startedAt >= OBJECT_COLLIDER_FRAME_BUDGET_MS)) break;
      this.entries.set(item, item.create());
      operations += 1;
    }
    // Prioritize additions, and share the same frame budget with removals.
    for (const [item, collider] of this.entries) {
      if (operations >= OBJECT_COLLIDER_FRAME_LIMIT
        || now() - startedAt >= OBJECT_COLLIDER_FRAME_BUDGET_MS) break;
      if (collider == null) continue;
      if (Math.hypot(
        item.position[0] - anchor[0],
        item.position[1] - anchor[1],
        item.position[2] - anchor[2],
      ) - item.radius <= OBJECT_COLLIDER_RELEASE_DISTANCE) continue;
      this.remove(collider);
      this.entries.set(item, null);
      operations += 1;
    }
    return pending.every(({ item }) => this.entries.get(item) != null);
  }
}
