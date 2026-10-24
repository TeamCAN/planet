import { Vector3 } from 'three';
import type { GrenadeTrajectoryInput, GrenadeTrajectoryPrediction } from './predictGrenadeTrajectory';
import { predictGrenadeTrajectory } from './predictGrenadeTrajectory';
import { recordCpuCounter } from '@/global/utils/cpuFrameProfiler';

interface Stamp { shape: unknown; values: number[]; seen: number }
export class TrajectoryPreviewCache {
  private position = new Vector3(Infinity, 0, 0);
  private velocity = new Vector3();
  private min = new Vector3();
  private max = new Vector3();
  private center = new Vector3();
  private half = new Vector3();
  private stamps = new Map<number, Stamp>();
  private generation = 0;
  private world: GrenadeTrajectoryInput['rapierWorld'] | null = null;
  private body: GrenadeTrajectoryInput['ignoredRigidBody'];
  private at = -Infinity;

  invalidate(): void { this.at = -Infinity; }

  update(input: GrenadeTrajectoryInput, output: GrenadeTrajectoryPrediction, now: number): boolean {
    const inputChanged = this.world !== input.rapierWorld || this.body !== input.ignoredRigidBody || !this.position.equals(input.position) || !this.velocity.equals(input.velocity);
    let changed = inputChanged;
    if (inputChanged) this.stamps.clear();
    else {
      this.generation++;
      input.rapierWorld.collidersWithAabbIntersectingAabb(this.center, this.half, collider => {
        if (((collider.collisionGroups() >>> 16) & 0x0009) === 0 || !collider.isEnabled() || (input.ignoredRigidBody && collider.parent()?.handle === input.ignoredRigidBody.handle)) return true;
        const p = collider.translation(), q = collider.rotation();
        const shape = collider.shape as { radius?: number; halfHeight?: number; halfExtents?: { x: number; y: number; z: number } };
        const values = [p.x, p.y, p.z, q.x, q.y, q.z, q.w, collider.collisionGroups(),
          shape.radius ?? 0, shape.halfHeight ?? 0, shape.halfExtents?.x ?? 0, shape.halfExtents?.y ?? 0, shape.halfExtents?.z ?? 0];
        const stamp = this.stamps.get(collider.handle);
        if (!stamp || stamp.shape !== collider.shape || values.some((value, i) => value !== stamp.values[i])) {
          changed = true;
          this.stamps.set(collider.handle, { shape: collider.shape, values, seen: this.generation });
        } else stamp.seen = this.generation;
        return true;
      });
      for (const [handle, stamp] of this.stamps) if (stamp.seen !== this.generation) { this.stamps.delete(handle); changed = true; }
    }
    if (!changed && now - this.at < 50) { recordCpuCounter('Trajectory preview reused', 1); return false; }
    predictGrenadeTrajectory(input, output);
    this.position.copy(input.position); this.velocity.copy(input.velocity);
    this.world = input.rapierWorld; this.body = input.ignoredRigidBody; this.at = now;
    this.min.copy(input.position); this.max.copy(input.position);
    for (const point of output.points) { this.min.min(point); this.max.max(point); }
    // 기존 충돌점 뒤에 새로 나타나는 장애물과 broadphase 경계 오차를 포함
    this.min.addScalar(-2); this.max.addScalar(2);
    this.center.addVectors(this.min, this.max).multiplyScalar(0.5);
    this.half.subVectors(this.max, this.min).multiplyScalar(0.5);
    recordCpuCounter('Trajectory preview predictions', 1);
    return true;
  }
}
