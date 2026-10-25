export function takeQueuedColliderIds(
  queue: number[], queued: Set<number>, mounted: Set<number>, limit: number,
): number[] {
  const next: number[] = [];
  while (queue.length && next.length < limit) {
    const id = queue.shift()!;
    queued.delete(id);
    if (mounted.has(id)) continue;
    mounted.add(id);
    next.push(id);
  }
  return next;
}
