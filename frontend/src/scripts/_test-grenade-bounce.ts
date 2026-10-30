import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import type { Character } from '../core/traits/CharacterRef';
import { computeGrenadeThrowKinematics } from '../features/weapon/utils/computeGrenadeThrowKinematics';
import { captureGrenadeIncomingVelocity, computeGrenadeBounceVelocity, createGrenadeBounceState,
  GRENADE_BOUNCE_RETENTION, GRENADE_MAX_BOUNCES, updateGrenadeGroundBounce } from '../features/weapon/utils/grenadeGroundBounce';

const near = (actual: number, expected: number, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
const results: object[] = [];
// Both trajectory previews and real throws must retain the full downward aim.
for (const up of [new Vector3(0, 1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, -1)]) {
  const forward = new Vector3(1, 1, 1).projectOnPlane(up).normalize();
  for (const downward of [0, .5, .95, 1]) {
    const aim = forward.clone().multiplyScalar(Math.sqrt(1 - downward * downward)).addScaledVector(up, -downward);
    const character = { up, aimForward: aim, planarForward: forward, visualPosition: up.clone().multiplyScalar(501) } as Character;
    const result = computeGrenadeThrowKinematics(character, { throwSpeed: 32, radius: .22 }, { position: new Vector3(), velocity: new Vector3() });
    near(result.velocity.length(), 32);
    near(result.velocity.clone().normalize().distanceTo(aim), 0);
    assert.ok(result.position.toArray().every(Number.isFinite), 'vertical aim must retain a valid spawn position');
  }
}
for (const slope of [-25, 0, 25]) {
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), slope * Math.PI / 180);
  const normal = new Vector3(0, 1, 0).applyQuaternion(rotation);
  const forward = new Vector3(1, 0, 0).applyQuaternion(rotation);
  for (const degrees of [0, 30, 44.9, 45, 45.1, 60, 85, 89.9]) {
    const theta = degrees * Math.PI / 180;
    const incoming = forward.clone().multiplyScalar(Math.sin(theta) * 10).addScaledVector(normal, -Math.cos(theta) * 10);
    const outgoing = new Vector3();
    near(computeGrenadeBounceVelocity(incoming, normal, outgoing)!, theta);
    near(outgoing.length(), 5);
    const elevation = Math.asin(Math.min(1, outgoing.clone().normalize().dot(normal))) * 180 / Math.PI;
    near(elevation, Math.min(degrees, 90 - degrees), 1e-5);
    assert.ok(elevation <= 45 + 1e-5, 'all outgoing elevations must stay at or below 45 degrees');
    if (degrees > 0) near(outgoing.clone().projectOnPlane(normal).normalize().dot(forward), 1);
  }
}
let incoming = new Vector3(Math.sqrt(3) * 5, -5, 0);
const speeds: number[] = [];
for (let i = 0; i < 3; i++) {
  const outgoing = new Vector3();
  computeGrenadeBounceVelocity(incoming, new Vector3(0, 1, 0), outgoing);
  speeds.push(outgoing.length());
  incoming = new Vector3(outgoing.x, -outgoing.y, outgoing.z);
}
[5, 2.5, 1.25].forEach((expected, index) => near(speeds[index], expected));
assert.equal(computeGrenadeBounceVelocity(new Vector3(1, 1, 0), new Vector3(0, 1, 0), new Vector3()), null, 'departing contacts cannot bounce twice');
assert.equal(computeGrenadeBounceVelocity(new Vector3(), new Vector3(0, 1, 0), new Vector3()), null);

await RAPIER.init();
for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
  for (const slope of [-20, 0, 20]) {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 }); world.timestep = dt;
    const angle = slope * Math.PI / 180;
    const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), angle);
    const normal = new Vector3(0, 1, 0).applyQuaternion(rotation), forward = new Vector3(1, 0, 0).applyQuaternion(rotation);
    const floor = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(-normal.x * .25, 500 - normal.y * .25, 0).setRotation(rotation));
    world.createCollider(RAPIER.ColliderDesc.cuboid(50, .25, 50).setFriction(1.2).setRestitution(.1), floor);
    const start = new Vector3(0, 500, 0).addScaledVector(normal, 1.22);
    const velocity = forward.clone().multiplyScalar(Math.sqrt(3) * 5).addScaledVector(normal, -5);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(start.x, start.y, start.z).setLinvel(velocity.x, velocity.y, velocity.z).setCcdEnabled(true));
    const collider = world.createCollider(RAPIER.ColliderDesc.ball(.22).setFriction(1.2).setRestitution(.1), body);
    const state = createGrenadeBounceState();
    let bounces = 0;
    for (let step = 0; step < Math.ceil(.8 / dt); step++) {
      captureGrenadeIncomingVelocity(body, state); world.step();
      if (!updateGrenadeGroundBounce(world, body, collider, state)) continue;
      bounces++;
      const after = body.linvel();
      const actual = new Vector3(after.x, after.y, after.z);
      near(actual.length() / state.incoming.length(), GRENADE_BOUNCE_RETENTION);
      near(Math.asin(actual.clone().normalize().dot(normal)) * 180 / Math.PI, 30, .001);
      near(actual.clone().projectOnPlane(normal).normalize().dot(forward), 1);
    }
    assert.equal(bounces, 1, 'persistent contact and multiple solver manifolds must not multiply damping');
    results.push({ slope, hz: Math.round(1 / dt), incidenceDegrees: 60, outgoingElevationDegrees: 30, speedRatio: .5, bounces });
    world.free();
  }
}
// Repeated landings, including rebounds too small to leave the solver contact margin.
for (const hz of [30, 60, 120]) {
 for (const initial of [new Vector3(20, -12, 0), new Vector3(.4, -.2, 0), new Vector3(0, -.2, 0)]) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 }); world.timestep = 1 / 120;
  world.timestep = 1 / hz;
  const floor = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 499.75, 0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(100, .25, 100), floor);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 500.23, 0).setLinvel(initial.x, initial.y, initial.z).setCcdEnabled(true));
  const collider = world.createCollider(RAPIER.ColliderDesc.ball(.22), body);
  const state = createGrenadeBounceState(); let bounces = 0;
  for (let step = 0; step < hz * 5; step++) {
    body.applyImpulse({ x: 0, y: -9.81 * body.mass() * world.timestep, z: 0 }, false);
    captureGrenadeIncomingVelocity(body, state); world.step();
    const exhausted = state.bounces === GRENADE_MAX_BOUNCES;
    const relaunched = updateGrenadeGroundBounce(world, body, collider, state);
    if (exhausted && state.incoming.y < 0) assert.ok(body.linvel().y <= 1e-5, 'a fourth native upward rebound must be suppressed');
    if (!relaunched) continue;
    bounces++;
    const v = body.linvel(); near(Math.hypot(v.x, v.y, v.z) / state.incoming.length(), .5);
    const elevation = Math.asin(Math.min(1, state.outgoing.clone().normalize().dot(state.normal))) * 180 / Math.PI;
    assert.ok(elevation <= 45 + 1e-5, 'every real relaunch must stay below 45 degrees');
  }
  assert.equal(bounces, GRENADE_MAX_BOUNCES, `must relaunch exactly three times, including short persistent contacts at ${hz}Hz: ${initial.toArray()}`);
  assert.equal(state.bounces, GRENADE_MAX_BOUNCES);
  near(body.linvel().y, 0, .001);
  world.free();
 }
}
console.log(JSON.stringify({ passed: ['incidence <= 45 uses incidence; incidence > 45 uses its complement', 'outgoing angle always <= 45 degrees', 'tangent heading preserved on slopes', '10 -> 5 -> 2.5 -> 1.25', 'pre-solver velocity capture', 'exactly three relaunches including tiny persistent contacts', 'no fourth native bounce', '30/60/120 Hz'], results }, null, 2));
