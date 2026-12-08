import { Vector3 } from 'three';
import type { Collider, RigidBody, World } from '@dimforge/rapier3d-compat';

export class GroundProbeCache {
  private world: World | null = null;
  private candidate = new Vector3(Infinity, 0, 0);
  private up = new Vector3();
  private radius = -1;
  private body?: RigidBody;
  private stamps: { collider: Collider; shape: unknown; values: Float64Array }[] = [];
  private valid = false;
  private readonly scratch = new Float64Array(14);
  private supported = false;
  private result = new Vector3();
  restore(world: World, candidate: Vector3, up: Vector3, radius: number, body: RigidBody | undefined, colliders: readonly Collider[], target: Vector3): boolean | null {
    let same = this.valid && this.world === world && this.body === body && this.radius === radius && this.candidate.equals(candidate) && this.up.equals(up) && this.stamps.length === colliders.length;
    this.world = world; this.body = body; this.radius = radius; this.candidate.copy(candidate); this.up.copy(up);
    for (let i = 0; i < colliders.length; i++) {
      const collider = colliders[i], p = collider.translation(), q = collider.rotation();
      const shape = collider.shape as { radius?: number; halfHeight?: number; halfExtents?: { x: number; y: number; z: number } };
      const half = shape.halfExtents ? collider.halfExtents() : undefined;
      const values = this.scratch;
      values[0] = p.x; values[1] = p.y; values[2] = p.z; values[3] = q.x; values[4] = q.y; values[5] = q.z; values[6] = q.w;
      values[7] = collider.collisionGroups(); values[8] = shape.radius == null ? 0 : collider.radius();
      values[9] = shape.halfHeight == null ? 0 : collider.halfHeight();
      values[10] = half?.x ?? 0; values[11] = half?.y ?? 0; values[12] = half?.z ?? 0; values[13] = Number(collider.isEnabled());
      const previous = this.stamps[i];
      if (!previous || previous.collider !== collider || previous.shape !== shape || values.some((v, j) => v !== previous.values[j])) {
        same = false;
        if (previous) { previous.collider = collider; previous.shape = shape; previous.values.set(values); }
        else this.stamps[i] = { collider, shape, values: values.slice() };
      }
    }
    this.stamps.length = colliders.length;
    if (!same) return null;
    if (this.supported) target.copy(this.result);
    return this.supported;
  }
  remember(supported: boolean, result: Vector3): void { this.valid = true; this.supported = supported; if (supported) this.result.copy(result); }
}
