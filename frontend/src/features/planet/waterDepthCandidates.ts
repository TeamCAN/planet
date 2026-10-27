import { InterleavedBufferAttribute, Vector3, type BufferGeometry, type Camera, type Group, type Mesh } from 'three';
import { createGeometryCullingTarget } from '@/core/systems/updateCullingSystem';

// 모든 지형 삼각형 내부에 포함되는 구를 사용해 수면 아래 지형도 보수적으로 보존
export function minimumTerrainCore(geometries: readonly BufferGeometry[]): number {
  let minimum = Infinity;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (const geometry of geometries) {
    const p = geometry.getAttribute('position'), index = geometry.getIndex();
    const count = index?.count ?? p.count;
    for (let i = 0; i + 2 < count; i += 3) {
      a.fromBufferAttribute(p, index ? index.getX(i) : i);
      b.fromBufferAttribute(p, index ? index.getX(i + 1) : i + 1);
      c.fromBufferAttribute(p, index ? index.getX(i + 2) : i + 2);
      minimum = Math.min(minimum, Math.min(a.length(), b.length(), c.length()) - Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)));
    }
  }
  return Number.isFinite(minimum) ? Math.max(0, minimum - 1) : 0;
}

export function createWaterDepthCandidates(root: Group, geometries: readonly BufferGeometry[]) {
  const version = (geometry: BufferGeometry) => {
    const position = geometry.getAttribute('position');
    return position instanceof InterleavedBufferAttribute ? position.data.version : position.version;
  };
  const radius = minimumTerrainCore(geometries), cameraLocal = new Vector3();
  const entries = root.children.map((object, i) => ({
    mesh: object as Mesh,
    position: geometries[i].getAttribute('position'),
    index: geometries[i].index,
    indexVersion: geometries[i].index?.version,
    version: version(geometries[i]),
    target: createGeometryCullingTarget(object, root, geometries[i], { occluderRadius: radius, insideBehavior: 'show' }),
  }));
  return (camera: Camera) => {
    camera.getWorldPosition(cameraLocal); root.worldToLocal(cameraLocal);
    const cameraSq = cameraLocal.lengthSq(), radiusSq = radius * radius;
    const unchanged = entries.length === geometries.length && entries.every((entry, i) => entry.position === geometries[i].getAttribute('position')
      && entry.version === version(geometries[i]) && entry.index === geometries[i].index && entry.indexVersion === geometries[i].index?.version);
    let candidates = 0;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i], point = entry.target.localOccludeePoint;
      let visible = true;
      if (unchanged && radius > 0 && camera.type !== 'OrthographicCamera' && cameraSq > radiusSq) {
        const pointSq = point.lengthSq(), dot = cameraLocal.dot(point), difference = dot - radiusSq;
        visible = pointSq < radiusSq || dot >= radiusSq || difference * difference <= (cameraSq - radiusSq) * (pointSq - radiusSq);
      }
      entry.mesh.visible = visible;
      if (visible) candidates++;
    }
    return candidates;
  };
}
