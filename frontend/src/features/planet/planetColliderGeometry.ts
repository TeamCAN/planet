import * as THREE from 'three';

export interface PlanetColliderGeometry {
  vertices: Float32Array;
  indices: Uint32Array;
}

export interface PlanetColliderTile extends PlanetColliderGeometry {
  id: number;
  centerDirection: [number, number, number];
  angularRadius: number;
}

export type PlanetSurfacePosition = [number, number, number];

const DEFAULT_MAX_TRIANGLES_PER_TILE = 1536;
const SURFACE_QUERY_ANGULAR_MARGIN = 0.02;
const SURFACE_QUERY_EPSILON = 1e-6;

// 정확 충돌 타일에서 방사형 광선과 가장 가까운 지형 표면 조회
export function samplePlanetColliderSurface(
  tiles: readonly PlanetColliderTile[],
  direction: readonly [number, number, number],
  rayStartRadius: number,
): PlanetSurfacePosition | null {
  const inverseLength = 1 / Math.hypot(direction[0], direction[1], direction[2]);
  if (!Number.isFinite(inverseLength)) return null;
  const dx = direction[0] * inverseLength;
  const dy = direction[1] * inverseLength;
  const dz = direction[2] * inverseLength;
  let nearestDistance = Number.POSITIVE_INFINITY;

  for (const tile of tiles) {
    const centerDot = tile.centerDirection[0] * dx
      + tile.centerDirection[1] * dy
      + tile.centerDirection[2] * dz;
    if (centerDot < Math.cos(tile.angularRadius + SURFACE_QUERY_ANGULAR_MARGIN)) continue;

    const vertices = tile.vertices;
    const indices = tile.indices;
    for (let offset = 0; offset < indices.length; offset += 3) {
      const a = indices[offset] * 3;
      const b = indices[offset + 1] * 3;
      const c = indices[offset + 2] * 3;
      const edge1x = vertices[b] - vertices[a];
      const edge1y = vertices[b + 1] - vertices[a + 1];
      const edge1z = vertices[b + 2] - vertices[a + 2];
      const edge2x = vertices[c] - vertices[a];
      const edge2y = vertices[c + 1] - vertices[a + 1];
      const edge2z = vertices[c + 2] - vertices[a + 2];
      const rayX = -dx;
      const rayY = -dy;
      const rayZ = -dz;
      const px = rayY * edge2z - rayZ * edge2y;
      const py = rayZ * edge2x - rayX * edge2z;
      const pz = rayX * edge2y - rayY * edge2x;
      const determinant = edge1x * px + edge1y * py + edge1z * pz;
      if (Math.abs(determinant) < SURFACE_QUERY_EPSILON) continue;

      const inverseDeterminant = 1 / determinant;
      const tx = dx * rayStartRadius - vertices[a];
      const ty = dy * rayStartRadius - vertices[a + 1];
      const tz = dz * rayStartRadius - vertices[a + 2];
      const u = (tx * px + ty * py + tz * pz) * inverseDeterminant;
      if (u < -SURFACE_QUERY_EPSILON || u > 1 + SURFACE_QUERY_EPSILON) continue;
      const qx = ty * edge1z - tz * edge1y;
      const qy = tz * edge1x - tx * edge1z;
      const qz = tx * edge1y - ty * edge1x;
      const v = (rayX * qx + rayY * qy + rayZ * qz) * inverseDeterminant;
      if (v < -SURFACE_QUERY_EPSILON || u + v > 1 + SURFACE_QUERY_EPSILON) continue;
      const distance = (edge2x * qx + edge2y * qy + edge2z * qz) * inverseDeterminant;
      if (distance >= 0 && distance < nearestDistance) nearestDistance = distance;
    }
  }

  if (!Number.isFinite(nearestDistance)) return null;
  const radius = rayStartRadius - nearestDistance;
  return [dx * radius, dy * radius, dz * radius];
}

// 렌더 지형과 같은 삼각형을 유지하면서 중복 위치 정점만 공유
export function buildIndexedPlanetColliderGeometry(
  geometry: THREE.BufferGeometry,
): PlanetColliderGeometry {
  const position = geometry.getAttribute('position');
  return buildColliderGeometry(
    position,
    Array.from({ length: Math.floor(position.count / 3) }, (_, index) => index),
  );
}

// 공간적으로 인접한 정확한 삼각형을 작은 물리 타일로 분할
export function buildPlanetColliderTiles(
  geometry: THREE.BufferGeometry,
  firstTileId: number,
  maxTriangles = DEFAULT_MAX_TRIANGLES_PER_TILE,
): PlanetColliderTile[] {
  const position = geometry.getAttribute('position');
  const triangleRefs = Array.from(
    { length: Math.floor(position.count / 3) },
    (_, index) => index,
  );
  const leaves: number[][] = [];
  splitTriangles(position, triangleRefs, Math.max(128, maxTriangles), leaves);

  return leaves.map((refs, index) => ({
    id: firstTileId + index,
    ...buildColliderGeometry(position, refs),
    ...calculateAngularBounds(position, refs),
  }));
}

function buildColliderGeometry(
  position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  triangleRefs: readonly number[],
): PlanetColliderGeometry {
  const vertices: number[] = [];
  const indices = new Uint32Array(triangleRefs.length * 3);
  const vertexLookup = new Map<string, number>();

  for (let triangleOffset = 0; triangleOffset < triangleRefs.length; triangleOffset++) {
    const sourceBase = triangleRefs[triangleOffset] * 3;
    for (let corner = 0; corner < 3; corner++) {
      const sourceIndex = sourceBase + corner;
      const x = position.getX(sourceIndex);
      const y = position.getY(sourceIndex);
      const z = position.getZ(sourceIndex);
      const key = `${x}:${y}:${z}`;
      let vertexIndex = vertexLookup.get(key);
      if (vertexIndex === undefined) {
        vertexIndex = vertices.length / 3;
        vertexLookup.set(key, vertexIndex);
        vertices.push(x, y, z);
      }
      indices[triangleOffset * 3 + corner] = vertexIndex;
    }
  }

  return {
    vertices: Float32Array.from(vertices),
    indices,
  };
}

function splitTriangles(
  position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  refs: number[],
  maxTriangles: number,
  leaves: number[][],
): void {
  if (refs.length <= maxTriangles) {
    leaves.push(refs);
    return;
  }

  const min = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  const max = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (const ref of refs) {
    const base = ref * 3;
    const centroid = [
      position.getX(base) + position.getX(base + 1) + position.getX(base + 2),
      position.getY(base) + position.getY(base + 1) + position.getY(base + 2),
      position.getZ(base) + position.getZ(base + 1) + position.getZ(base + 2),
    ];
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], centroid[axis]);
      max[axis] = Math.max(max[axis], centroid[axis]);
    }
  }

  let splitAxis = 0;
  if (max[1] - min[1] > max[splitAxis] - min[splitAxis]) splitAxis = 1;
  if (max[2] - min[2] > max[splitAxis] - min[splitAxis]) splitAxis = 2;
  refs.sort((left, right) => (
    getTriangleCentroidAxis(position, left, splitAxis)
    - getTriangleCentroidAxis(position, right, splitAxis)
  ));
  const middle = Math.ceil(refs.length / 2);
  splitTriangles(position, refs.slice(0, middle), maxTriangles, leaves);
  splitTriangles(position, refs.slice(middle), maxTriangles, leaves);
}

function getTriangleCentroidAxis(
  position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  triangleRef: number,
  axis: number,
): number {
  const base = triangleRef * 3;
  if (axis === 0) return position.getX(base) + position.getX(base + 1) + position.getX(base + 2);
  if (axis === 1) return position.getY(base) + position.getY(base + 1) + position.getY(base + 2);
  return position.getZ(base) + position.getZ(base + 1) + position.getZ(base + 2);
}

function calculateAngularBounds(
  position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  refs: readonly number[],
): Pick<PlanetColliderTile, 'centerDirection' | 'angularRadius'> {
  const center = new THREE.Vector3();
  const direction = new THREE.Vector3();
  for (const ref of refs) {
    const base = ref * 3;
    for (let corner = 0; corner < 3; corner++) {
      direction.fromBufferAttribute(position, base + corner).normalize();
      center.add(direction);
    }
  }
  center.normalize();

  let angularRadius = 0;
  for (const ref of refs) {
    const base = ref * 3;
    for (let corner = 0; corner < 3; corner++) {
      direction.fromBufferAttribute(position, base + corner).normalize();
      angularRadius = Math.max(
        angularRadius,
        Math.acos(THREE.MathUtils.clamp(center.dot(direction), -1, 1)),
      );
    }
  }
  return {
    centerDirection: center.toArray(),
    angularRadius,
  };
}
