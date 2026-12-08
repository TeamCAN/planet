import { Ball, QueryFilterFlags, type Collider, type RigidBody, type World } from '@dimforge/rapier3d-compat';
import { recordCpuCounter } from '@/global/utils/cpuFrameProfiler';
import { playerSettings } from './constants';

const shape = new Ball(playerSettings.groundProbe.radius);
const origin = { x: 0, y: 0, z: 0 };
const down = { x: 0, y: 0, z: 0 };
const identity = { x: 0, y: 0, z: 0, w: 1 };
// Only terrain and solid obstacles support jumps. Water, actors and sensors do not.
const SUPPORT_GROUPS = (0x8000 << 16) | 0x0009;

export function hasJumpSupport(world: World, collider: Collider, body: RigidBody,
  up: { x: number; y: number; z: number }, verticalVelocity: number) {
  if (verticalVelocity > 0.1) return false;
  const position = body.translation();
  const foot = playerSettings.standingCollider.halfHeight + playerSettings.standingCollider.radius;
  const offset = -foot + playerSettings.groundProbe.radius + playerSettings.groundProbe.lift;
  origin.x = position.x + up.x * offset;
  origin.y = position.y + up.y * offset;
  origin.z = position.z + up.z * offset;
  down.x = -up.x; down.y = -up.y; down.z = -up.z;
  recordCpuCounter('Jump support casts', 1);
  const hit = world.castShape(origin, identity, down, shape, 0,
    playerSettings.groundProbe.lift + playerSettings.groundProbe.depth, true,
    QueryFilterFlags.EXCLUDE_SENSORS, SUPPORT_GROUPS, collider, body);
  if (!hit) return false;
  return hit.normal1.x * up.x + hit.normal1.y * up.y + hit.normal1.z * up.z
    >= Math.cos(playerSettings.controller.maxSlopeClimbAngle);
}
