export type ColliderPosition = readonly [number, number, number];

export interface StreamedCollider<T> {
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
  private remove: (collider: T) => void;

  constructor(remove: (collider: T) => void) {
    this.remove = remove;
  }

  register(items: readonly StreamedCollider<T>[]): () => void {
    for (const item of items) this.entries.set(item, null);
    return () => {
      for (const item of items) {
        const collider = this.entries.get(item);
        if (collider != null) this.remove(collider);
        this.entries.delete(item);
      }
    };
  }

  update(anchor: ColliderPosition, now = () => performance.now()): boolean {
    const startedAt = now();
    const pending: { item: StreamedCollider<T>; distance: number }[] = [];
    let operations = 0;
    for (const [item, collider] of this.entries) {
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
