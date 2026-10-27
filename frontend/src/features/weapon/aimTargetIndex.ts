import { Box3, InstancedMesh, SkinnedMesh, type Object3D, type Ray } from 'three';

export interface AimTarget { id: string; model: Object3D; bounds: Box3; order: number }
interface Node { bounds: Box3; targets?: AimTarget[]; left?: Node; right?: Node }

export function measureAimTarget(model: Object3D): Box3 {
  model.updateWorldMatrix(true, true);
  model.traverse(object => {
    if (object instanceof SkinnedMesh || object instanceof InstancedMesh) object.computeBoundingBox();
  });
  return new Box3().setFromObject(model).expandByScalar(1e-6);
}

export class AimTargetIndex {
  private root?: Node;
  private unbounded: AimTarget[];
  constructor(targets: AimTarget[]) {
    this.unbounded = targets.filter(target => target.bounds.isEmpty());
    const build = (entries: AimTarget[]): Node => {
      const bounds = new Box3();
      for (const target of entries) bounds.union(target.bounds);
      if (entries.length <= 8) return { bounds, targets: entries };
      const x = bounds.max.x - bounds.min.x, y = bounds.max.y - bounds.min.y, z = bounds.max.z - bounds.min.z;
      const axis = x >= y && x >= z ? 'x' : y >= z ? 'y' : 'z';
      entries.sort((a, b) => a.bounds.min[axis] + a.bounds.max[axis] - b.bounds.min[axis] - b.bounds.max[axis]);
      const mid = entries.length >>> 1;
      return { bounds, left: build(entries.slice(0, mid)), right: build(entries.slice(mid)) };
    };
    const bounded = targets.filter(target => !target.bounds.isEmpty());
    if (bounded.length) this.root = build(bounded);
  }
  query(ray: Ray, range: number): AimTarget[] {
    const found: AimTarget[] = [...this.unbounded];
    const visit = (node: Node) => {
      if (!ray.intersectsBox(node.bounds) || node.bounds.distanceToPoint(ray.origin) > range) return;
      if (node.targets) for (const target of node.targets) {
        if (ray.intersectsBox(target.bounds) && target.bounds.distanceToPoint(ray.origin) <= range) found.push(target);
      }
      else { visit(node.left!); visit(node.right!); }
    };
    if (this.root) visit(this.root);
    // 동일 거리 hit의 기존 ECS 순서 보존
    return found.sort((a, b) => a.order - b.order);
  }
}
