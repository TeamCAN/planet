import { Vector3 } from 'three';
import { getChunkCorners } from '../geometry/IndexedIcosahedron';

const bounds = Array.from({ length: 20 }, (_, id) => {
  const corners = getChunkCorners(id).map(corner => new Vector3(...corner).normalize());
  const center = corners.reduce((sum, corner) => sum.add(corner), new Vector3()).normalize();
  return { center, radius: Math.max(...corners.map(corner => center.angleTo(corner))) };
});
const direction = new Vector3();

export function snowProjectionTouchesChunks(center: Vector3, halfSize: number, chunks: readonly number[]): boolean {
  const radius = center.length();
  if (radius < 1 || !Number.isFinite(radius)) return true;
  direction.copy(center).divideScalar(radius);
  const reach = Math.atan(Math.SQRT2 * halfSize / radius) + 1e-5;
  return chunks.some(id => !bounds[id] || bounds[id].center.angleTo(direction) <= bounds[id].radius + reach);
}
