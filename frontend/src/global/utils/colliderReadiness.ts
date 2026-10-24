const blockers = new WeakMap<object, Set<object>>();

export function setColliderReadiness(world: object, owner: object, ready: boolean): void {
  let pending = blockers.get(world);
  if (ready) { pending?.delete(owner); return; }
  if (!pending) { pending = new Set(); blockers.set(world, pending); }
  pending.add(owner);
}

export function isColliderWorldReady(world: object): boolean {
  return !blockers.get(world)?.size;
}
