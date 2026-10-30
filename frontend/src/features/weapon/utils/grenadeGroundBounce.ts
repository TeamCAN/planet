import type { Collider, RigidBody, World } from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';

export const GRENADE_BOUNCE_RETENTION = .4;
export const GRENADE_MAX_BOUNCES = 3;

/** Angles are relative to the outward ground normal and its tangent plane. */
export function computeGrenadeBounceVelocity(incoming: Vector3, normal: Vector3, output: Vector3, heading?: Vector3): number | null {
  const speed = incoming.length(), normalLength = normal.length();
  if (speed < 1e-6 || normalLength < 1e-6) return null;
  const nx = normal.x / normalLength, ny = normal.y / normalLength, nz = normal.z / normalLength;
  const dot = incoming.x * nx + incoming.y * ny + incoming.z * nz;
  if (dot >= -1e-6) return null; // Already leaving the ground, or only resting on it.
  const incidence = Math.acos(Math.min(1, Math.max(0, -dot / speed)));
  const elevation = incidence > Math.PI / 4 ? Math.PI / 2 - incidence : incidence;
  let tx = incoming.x - dot * nx, ty = incoming.y - dot * ny, tz = incoming.z - dot * nz;
  let tangentLength = Math.hypot(tx, ty, tz);
  if (tangentLength < 1e-6) {
    // A perpendicular impact has no tangent heading. Reuse the last heading,
    // then a stable tangent, so a zero-degree output does not lose its magnitude.
    const hx = heading?.x ?? (Math.abs(nx) < .9 ? 1 : 0);
    const hy = heading?.y ?? 0;
    const hz = heading?.z ?? (Math.abs(nx) < .9 ? 0 : 1);
    const normalPart = hx * nx + hy * ny + hz * nz;
    tx = hx - normalPart * nx; ty = hy - normalPart * ny; tz = hz - normalPart * nz;
    tangentLength = Math.hypot(tx, ty, tz);
    if (tangentLength < 1e-6) {
      tx = Math.abs(nx) < .9 ? 1 - nx * nx : -nz * nx;
      ty = Math.abs(nx) < .9 ? -nx * ny : -nz * ny;
      tz = Math.abs(nx) < .9 ? -nx * nz : 1 - nz * nz;
      tangentLength = Math.hypot(tx, ty, tz);
    }
  }
  const tangentScale = Math.cos(elevation) / tangentLength;
  const lift = Math.sin(elevation);
  output.set(tx * tangentScale + nx * lift, ty * tangentScale + ny * lift, tz * tangentScale + nz * lift)
    .multiplyScalar(speed * GRENADE_BOUNCE_RETENTION);
  return incidence;
}

export function createGrenadeBounceState() {
  return { incoming: new Vector3(), outgoing: new Vector3(), normal: new Vector3(),
    up: new Vector3(), lastNormal: new Vector3(), heading: new Vector3(1, 0, 0),
    bounces: 0, captured: false };
}
export type GrenadeBounceState = ReturnType<typeof createGrenadeBounceState>;

/** Capture before Rapier changes velocity through friction and collision resolution. */
export function captureGrenadeIncomingVelocity(body: RigidBody, state: GrenadeBounceState) {
  const v = body.linvel();
  state.incoming.set(v.x, v.y, v.z); state.captured = true;
}

/** Called after every physics step, independently of React's delayed collision events. */
export function updateGrenadeGroundBounce(world: World, body: RigidBody, collider: Collider, state: GrenadeBounceState): boolean {
  if (!state.captured) return false;
  const p = body.translation(); state.up.set(p.x, p.y, p.z).normalize();
  if (state.up.lengthSq() < .5) state.up.set(0, 1, 0);
  let grounded = false, bestApproach = 0;
  world.contactPairsWith(collider, other => {
    if (other.isSensor() || other.parent()?.isDynamic()) return;
    world.contactPair(collider, other, manifold => {
      let touching = false;
      for (let i = 0; i < manifold.numSolverContacts(); i++) {
        if (manifold.solverContactDist(i) <= .005) { touching = true; break; }
      }
      if (!touching) return;
      const n = manifold.normal();
      const alignment = n.x * state.up.x + n.y * state.up.y + n.z * state.up.z;
      if (Math.abs(alignment) < .2) return; // Walls keep their existing collision behavior.
      grounded = true;
      const sign = alignment < 0 ? -1 : 1;
      const approach = -(state.incoming.x * n.x + state.incoming.y * n.y + state.incoming.z * n.z) * sign;
      if (approach > bestApproach) {
        bestApproach = approach; state.normal.set(n.x * sign, n.y * sign, n.z * sign);
      }
    });
  });
  state.captured = false;
  if (!grounded || bestApproach <= 1e-6) return false;
  if (state.bounces >= GRENADE_MAX_BOUNCES) {
    // The next landing ends the third flight; suppress Rapier's native fourth bounce.
    const v = body.linvel();
    const lift = v.x * state.normal.x + v.y * state.normal.y + v.z * state.normal.z;
    if (lift > 0) {
      state.outgoing.set(v.x, v.y, v.z).addScaledVector(state.normal, -lift);
      body.setLinvel(state.outgoing, true);
    }
    return false;
  }
  // Small flights may never leave Rapier's contact margin. Rearm when velocity
  // turns downward instead of requiring the contact pair to disappear first.
  if (state.bounces > 0 && state.incoming.dot(state.lastNormal) >= -1e-6) return false;
  if (computeGrenadeBounceVelocity(state.incoming, state.normal, state.outgoing, state.heading) === null) return false;
  // Replace the solver's result: adding a new impulse on top would double-count its bounce.
  body.setLinvel(state.outgoing, true);
  state.bounces++;
  state.lastNormal.copy(state.normal);
  state.heading.copy(state.outgoing).projectOnPlane(state.normal).normalize();
  return true;
}
