const frames = new WeakMap<object, { time: number; scheduled: boolean }>();

/** Heavy full-CSM refresh marker; near-only updates leave room for the rear pass. */
export function markShadowFrameWork(renderer: object, time: number, scheduled: boolean): void {
  const frame = frames.get(renderer);
  if (frame) { frame.time = time; frame.scheduled = scheduled; }
  else frames.set(renderer, { time, scheduled });
}
export function hasShadowFrameWork(renderer: object, time: number): boolean {
  const frame = frames.get(renderer);
  return frame?.time === time && frame.scheduled;
}
