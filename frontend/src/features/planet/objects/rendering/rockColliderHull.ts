import { BufferGeometry, Vector3 } from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

const cache = new WeakMap<BufferGeometry, { vertices: Float32Array; indices: Uint32Array }>();

/** Compute one hull per visual geometry, rather than one hull per rock instance. */
export function getRockColliderHull(geometry: BufferGeometry) {
  const cached = cache.get(geometry);
  if (cached) return cached;
  const position = geometry.getAttribute('position');
  const points = Array.from({ length: position.count }, (_, index) =>
    new Vector3().fromBufferAttribute(position, index));
  const hull = new ConvexGeometry(points);
  const hullPosition = hull.getAttribute('position');
  const vertices: number[] = [];
  const indices: number[] = [];
  const byPosition = new Map<string, number>();
  for (let index = 0; index < hullPosition.count; index += 1) {
    const x = hullPosition.getX(index);
    const y = hullPosition.getY(index);
    const z = hullPosition.getZ(index);
    const key = `${x},${y},${z}`;
    let vertex = byPosition.get(key);
    if (vertex === undefined) {
      vertex = vertices.length / 3;
      byPosition.set(key, vertex);
      vertices.push(x, y, z);
    }
    indices.push(vertex);
  }
  hull.dispose();
  const result = { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
  cache.set(geometry, result);
  return result;
}
