const queues = new WeakMap<object, Promise<void>>();

export function enqueueGpuPreparation(
  renderer: object,
  prepare: () => Promise<void>,
  isCancelled: () => boolean = () => false,
): Promise<void> {
  const previous = queues.get(renderer) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(async () => {
    if (!isCancelled()) await prepare();
  });
  queues.set(renderer, next);
  void next.finally(() => {
    if (queues.get(renderer) === next) queues.delete(renderer);
  }).catch(() => undefined);
  return next;
}
