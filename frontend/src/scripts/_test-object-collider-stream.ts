import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { BoxGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import {
  ObjectColliderStream,
  OBJECT_COLLIDER_FRAME_LIMIT,
  type StreamedCollider,
} from '../features/planet/objects/rendering/objectColliderStream';
import { getRockColliderHull } from '../features/planet/objects/rendering/rockColliderHull';
import { ROCK_PRESETS } from '../features/planet/objects/rock/config/rockPresets';
import { createProceduralRockGeometry } from '../features/planet/objects/rock/geometry/proceduralRock';

const created: number[] = [];
const removed: number[] = [];
const stream = new ObjectColliderStream<number>((id) => removed.push(id));
const items: StreamedCollider<number>[] = Array.from({ length: 20 }, (_, index) => ({
  position: [index, 500, 0],
  radius: 1,
  create: () => { created.push(index); return index; },
}));
const unregister = stream.register([...items].reverse());
assert.equal(stream.update([0, 500, 0], () => 0), false);
assert.equal(created.length, OBJECT_COLLIDER_FRAME_LIMIT);
assert.deepEqual(created, [0, 1, 2, 3, 4, 5, 6, 7], 'Nearest obstacles must be prepared first');
assert.equal(stream.update([0, 500, 0], () => 0), false);
assert.equal(stream.update([0, 500, 0], () => 0), true);
assert.equal(created.length, 20);
stream.update([0, 500, 0], () => 0);
assert.equal(created.length, 20, 'Landing at the prepared position must reuse colliders');
stream.update([-160, 500, 0], () => 0);
assert.equal(removed.length, 0, 'Keep existing colliders in the hysteresis band');
stream.update([-500, 500, 0], () => 0);
assert.equal(removed.length, OBJECT_COLLIDER_FRAME_LIMIT, 'Removals also share the frame limit');
unregister();
assert.equal(removed.length, 20, 'Unregister must release every remaining collider once');
stream.update([0, 500, 0], () => 0);
assert.equal(created.length, 20, 'Unregistered queued work must never execute');

let elapsed = 0;
let slowCreated = 0;
const slow = new ObjectColliderStream<number>(() => undefined);
slow.register(items.map((item) => ({ ...item, create: () => { elapsed += 3; return ++slowCreated; } })));
assert.equal(slow.update([0, 500, 0], () => elapsed), false);
assert.equal(slowCreated, 1, 'Stop after a creation exceeds the time budget');

const distantCreated: number[] = [];
const bounded = new ObjectColliderStream<number>(() => undefined);
bounded.register([
  { position: [160, 500, 0], radius: 25, create: () => { distantCreated.push(1); return 1; } },
  { position: [300, 500, 0], radius: 1, create: () => { distantCreated.push(2); return 2; } },
]);
assert.equal(bounded.update([0, 500, 0], () => 0), true);
assert.deepEqual(distantCreated, [1], 'Include large obstacles whose surface is inside the load radius');
bounded.update([300, 500, 0], () => 0);
assert.deepEqual(distantCreated, [1, 2], 'Movement must load newly nearby obstacles');

const breakableCreated: string[] = [];
const breakableRemoved: string[] = [];
const breakable = new ObjectColliderStream<string>((collider) => breakableRemoved.push(collider));
breakable.register([
  { id: 'tree-a', position: [0, 500, 0], radius: 1, create: () => { breakableCreated.push('tree-a'); return 'tree-a'; } },
  { id: 'rock-b', position: [2, 500, 0], radius: 1, create: () => { breakableCreated.push('rock-b'); return 'rock-b'; } },
]);
assert.equal(breakable.update([0, 500, 0], () => 0), true);
breakable.setSuppressed('tree-a', true);
assert.deepEqual(breakableRemoved, ['tree-a'], 'Breaking an obstacle must release its live collider immediately');
assert.equal(breakable.update([0, 500, 0], () => 0), true, 'Broken obstacles must not block collider readiness');
assert.deepEqual(breakableCreated, ['tree-a', 'rock-b'], 'Broken obstacles must not be recreated while suppressed');
assert.deepEqual(breakable.getBounds('rock-b'), { position: [2, 500, 0], radius: 1 });
breakable.setSuppressed('tree-a', false);
breakable.update([0, 500, 0], () => 0);
assert.deepEqual(breakableCreated, ['tree-a', 'rock-b', 'tree-a'], 'Restored obstacles must stream back in');

await RAPIER.init();
const activeIds = new Set<number>();
const indexed = new ObjectColliderStream<number>((id) => { activeIds.delete(id); });
let seed = 91;
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const indexedItems: StreamedCollider<number>[] = Array.from({ length: 1000 }, (_, id) => ({
  id: `indexed-${id}`,
  position: [(random() - 0.5) * 1800, (random() - 0.5) * 1800, (random() - 0.5) * 1800],
  radius: id === 0 ? 1200 : random() * 100,
  create: () => { activeIds.add(id); return id; },
}));
const unregisterIndexed = indexed.register(indexedItems);
for (let step = 0; step < 40; step++) {
  const anchor: [number, number, number] = step < 20
    ? [step * 3 - 30, 0, 0]
    : [(random() - 0.5) * 1800, (random() - 0.5) * 1800, (random() - 0.5) * 1800];
  for (let frame = 0; frame < 150; frame++) indexed.update(anchor, () => 0);
  indexedItems.forEach((item, id) => {
    const distance = Math.hypot(...item.position.map((value, i) => value - anchor[i])) - item.radius;
    if (distance <= 140) assert.ok(activeIds.has(id), `Missing indexed collider ${id} at step ${step}`);
    if (distance > 200) assert.ok(!activeIds.has(id), `Distant collider retained ${id}`);
  });
  const searches = indexed.stats.searches;
  for (let frame = 0; frame < 100; frame++) indexed.update(anchor, () => 0);
  assert.equal(indexed.stats.searches, searches, 'Stationary frames must not repeat spatial searches');
}
indexed.setSuppressed('indexed-0', true);
assert.ok(!activeIds.has(0));
indexed.setSuppressed('indexed-0', false);
indexed.update([0, 0, 0], () => 0);
assert.ok(activeIds.has(0), 'Restoration must invalidate stationary search caches');
unregisterIndexed();
assert.equal(activeIds.size, 0);
assert.equal(indexed.update([0, 0, 0], () => 0), true);
const geometry = new BoxGeometry(2, 4, 6);
const hull = getRockColliderHull(geometry);
assert.equal(getRockColliderHull(geometry), hull, 'Reuse hull data for every instance of a variant');
assert.equal(hull.vertices.length, 8 * 3, 'Strip duplicate render vertices from collision geometry');
const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
const physicsStream = new ObjectColliderStream<RAPIER.Collider>((collider) => world.removeCollider(collider, true));
const release = physicsStream.register([{
  position: [0, 500, 0], radius: 10,
  create: () => {
    const scaled = Float32Array.from(hull.vertices, (v, i) => v * [2, 1, 0.5][i % 3]);
    const descriptor = RAPIER.ColliderDesc.convexMesh(scaled, hull.indices)!;
    return world.createCollider(descriptor.setTranslation(0, 500, 0).setRotation(rotation));
  },
}]);
assert.equal(physicsStream.update([0, 500, 0], () => 0), true);
world.step();
const hit = world.castRay(new RAPIER.Ray({ x: 10, y: 500, z: 0 }, { x: -1, y: 0, z: 0 }), 20, true);
assert.ok(hit, 'Prepared standalone fixed colliders must participate in Rapier queries');
assert.ok(Math.abs(hit.timeOfImpact - 8.5) < 0.001, 'Preserve instance rotation and nonuniform scale');
const collider = hit.collider;
const handle = collider.handle;
const lobbyMatrix = new Matrix4().compose(new Vector3(420, -34, -45), rotation, new Vector3(0.68, 0.68, 0.68));
const visualPosition = new Vector3(0, 500, 0).applyMatrix4(lobbyMatrix);
assert.notEqual(visualPosition.y, collider.translation().y);
physicsStream.update([0, 500, 0], () => 0);
assert.equal(world.colliders.get(handle), collider, 'Landing must retain the original physics object');
release();
assert.equal(world.colliders.len(), 0);
world.free();
geometry.dispose();
// Real presets include merged clusters: compare collision surfaces with the
// previous per-instance hull construction, not just an idealized box.
const comparisonWorld = new RAPIER.World({ x: 0, y: 0, z: 0 });
for (const preset of ROCK_PRESETS) {
  const rock = createProceduralRockGeometry(preset.geometry);
  const rockHull = getRockColliderHull(rock);
  const oldCollider = comparisonWorld.createCollider(RAPIER.ColliderDesc.convexHull(
    Float32Array.from(rock.getAttribute('position').array),
  )!);
  const newCollider = comparisonWorld.createCollider(RAPIER.ColliderDesc.convexMesh(
    rockHull.vertices, rockHull.indices,
  )!);
  rock.computeBoundingSphere();
  const center = rock.boundingSphere!.center;
  for (const direction of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [1, 1, 1]]) {
    const outward = new Vector3(...direction).normalize();
    const origin = center.clone().addScaledVector(outward, 100);
    const ray = new RAPIER.Ray(origin, outward.negate());
    const oldHit = oldCollider.castRay(ray, 200, true);
    const newHit = newCollider.castRay(ray, 200, true);
    assert.ok(Math.abs(oldHit - newHit) < 0.01, `${preset.key}: cached hull must preserve collision surface`);
  }
  comparisonWorld.removeCollider(oldCollider, true);
  comparisonWorld.removeCollider(newCollider, true);
  rock.dispose();
}
comparisonWorld.free();
console.log('Object collider streaming: budgets, readiness, hysteresis, cleanup, hull reuse and Rapier queries passed.');
