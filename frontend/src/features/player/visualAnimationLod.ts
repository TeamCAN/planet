export function visualAnimationInterval(distanceSq: number): number {
  return distanceSq > 120 * 120 ? 1 / 15 : distanceSq > 60 * 60 ? 1 / 30 : 0;
}
