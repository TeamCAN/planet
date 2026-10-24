export function projectedLodScale(viewportHeight: number, fov: number, zoom = 1): number {
  return Math.max(0.5, Math.min(2, viewportHeight / 1080 * Math.tan(Math.PI / 6) / Math.tan(fov * Math.PI / 360) * zoom));
}

export function selectSnowLod(distance: number, scale: number, thresholds: readonly number[], previous: number): number {
  if (distance > thresholds[thresholds.length - 1]) return -1;
  const projectedDistance = distance / scale;
  const selected = thresholds.findIndex(limit => projectedDistance <= limit);
  const next = selected < 0 ? thresholds.length - 1 : selected;
  if (previous >= 0 && previous < next && projectedDistance <= thresholds[previous] * 1.15) return previous;
  return next;
}
