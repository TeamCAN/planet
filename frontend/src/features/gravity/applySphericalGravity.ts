import type { World } from '@dimforge/rapier3d-compat';
import { isColliderWorldReady } from '@/global/utils/colliderReadiness';

const impulse = { x: 0, y: 0, z: 0 };
const strengths = new WeakMap<World, number>();

export function applySphericalGravity(world: World, delta: number, strength: number): number {
  if (!isColliderWorldReady(world)) return 0;
  const previous = strengths.get(world);
  if (previous !== undefined && previous !== strength) {
    world.forEachRigidBody(body => { if (body.isDynamic()) body.wakeUp(); });
  }
  strengths.set(world, strength);
  let dynamicBodies = 0;
  world.forEachActiveRigidBody(body => {
    if (!body.isDynamic() || body.isSleeping()) return;
    const position = body.translation();
    const radius = Math.hypot(position.x, position.y, position.z);
    if (radius === 0) return;
    const factor = -strength * body.mass() * delta / radius;
    impulse.x = position.x * factor;
    impulse.y = position.y * factor;
    impulse.z = position.z * factor;
    body.applyImpulse(impulse, false);
    dynamicBodies++;
  });
  return dynamicBodies;
}
