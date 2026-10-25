import { Box3, Sphere, Vector3, type Ray, type Frustum } from 'three';

interface Entry<T> { value: T; sphere: Sphere; order: number }
interface Node<T> { bounds: Box3; entries?: Entry<T>[]; left?: Node<T>; right?: Node<T> }

// 정적 청크의 실제 bounds를 포함하는 공간 색인
export class StaticSphereIndex<T> {
  private root?: Node<T>;
  private querySphere = new Sphere();
  private queryBox = new Box3();
  visited = 0;
  constructor(values: readonly T[], getBounds: (value: T) => Sphere) {
    const build = (entries: Entry<T>[]): Node<T> => {
      const bounds = new Box3();
      for (const entry of entries) bounds.union(entry.sphere.getBoundingBox(new Box3()));
      if (entries.length <= 8) return { bounds, entries };
      const size = bounds.getSize(new Vector3());
      const axis = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
      entries.sort((a, b) => a.sphere.center[axis] - b.sphere.center[axis]);
      const mid = entries.length >>> 1;
      return { bounds, left: build(entries.slice(0, mid)), right: build(entries.slice(mid)) };
    };
    if (values.length) this.root = build(values.map((value, order) => ({ value, order, sphere: getBounds(value).clone() })));
  }
  query(center: Vector3, radius: number, output: T[]): T[] {
    output.length = 0; this.visited = 0;
    this.querySphere.set(center, radius);
    this.querySphere.getBoundingBox(this.queryBox);
    const found: Entry<T>[] = [];
    const visit = (node: Node<T>) => {
      if (!node.bounds.intersectsBox(this.queryBox) || !node.bounds.intersectsSphere(this.querySphere)) return;
      if (node.entries) for (const entry of node.entries) {
        this.visited++;
        if (entry.sphere.intersectsSphere(this.querySphere)) found.push(entry);
      }
      else { visit(node.left!); visit(node.right!); }
    };
    if (this.root) visit(this.root);
    found.sort((a, b) => a.order - b.order);
    for (const entry of found) output.push(entry.value);
    return output;
  }
  queryRay(ray: Ray, maxDistance: number, output: T[]): T[] {
    output.length = 0; this.visited = 0;
    const point = new Vector3();
    const found: Entry<T>[] = [];
    const visit = (node: Node<T>) => {
      if (!node.bounds.containsPoint(ray.origin)) {
        const hit = ray.intersectBox(node.bounds, point);
        if (!hit || ray.origin.distanceToSquared(hit) > maxDistance * maxDistance) return;
      }
      if (node.entries) for (const entry of node.entries) {
        this.visited++;
        const inside = entry.sphere.containsPoint(ray.origin);
        const hit = inside ? ray.origin : ray.intersectSphere(entry.sphere, point);
        if (hit && ray.origin.distanceToSquared(hit) <= maxDistance * maxDistance) found.push(entry);
      }
      else { visit(node.left!); visit(node.right!); }
    };
    if (this.root) visit(this.root);
    found.sort((a, b) => a.order - b.order);
    for (const entry of found) output.push(entry.value);
    return output;
  }
  queryFrustum(frustum: Frustum, output: T[]): T[] {
    output.length = 0; this.visited = 0;
    const found: Entry<T>[] = [];
    const visit = (node: Node<T>) => {
      if (!frustum.intersectsBox(node.bounds)) return;
      if (node.entries) for (const entry of node.entries) {
        this.visited++;
        if (frustum.intersectsSphere(entry.sphere)) found.push(entry);
      }
      else { visit(node.left!); visit(node.right!); }
    };
    if (this.root) visit(this.root);
    found.sort((a, b) => a.order - b.order);
    for (const entry of found) output.push(entry.value);
    return output;
  }
}
