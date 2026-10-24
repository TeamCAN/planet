import { GroundProbeCache } from '../features/snowball/utils/GroundProbeCache';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { probeSnowballGround } from '../features/snowball/utils/probeSnowballGround';

await RAPIER.init();
const up = new Vector3(0, 1, 0);
const target = new Vector3();

for (const slope of [0, 1, 3]) {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    // Thin terrain, like the streamed planet mesh: y = 510 + slope * x.
    const vertices = new Float32Array([
        -20, 510 - slope * 20, -20,
        -20, 510 - slope * 20, 20,
        20, 510 + slope * 20, -20,
        20, 510 + slope * 20, 20,
    ]);
    world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, new Uint32Array([0, 1, 2, 2, 1, 3]))
        .setCollisionGroups(0x0001ffff));
    world.createCollider(RAPIER.ColliderDesc.cuboid(20, 1, 20)
        .setTranslation(0, 600, 0).setCollisionGroups(0x0001ffff).setSensor(true));
    world.step();
    for (const radius of [0.5, 3, 6]) {
        for (let frame = 0; frame < 240; frame++) {
            const candidate = new Vector3(Math.sin(frame * 0.2) * 4, 501, 0);
            assert.ok(probeSnowballGround(world, candidate, up, radius, target),
                `must find terrain above the old 4-unit probe: slope=${slope}, radius=${radius}, frame=${frame}`);
            const clearance = (target.y - slope * target.x - 510) / Math.hypot(1, slope);
            assert.ok(clearance >= radius - 0.002, `sphere penetrated slope: ${clearance} < ${radius}`);
            assert.ok(clearance < radius + 0.2, `must rest on terrain: slope=${slope} radius=${radius} frame=${frame} clearance=${clearance}`);
            assert.ok(target.clone().normalize().distanceTo(candidate.clone().normalize()) < 1e-6,
                'keep the horizontal push anchor');
        }
    }
    assert.equal(probeSnowballGround(world, new Vector3(0, 700, 0), up, 0.5, target), false,
        'terrain below the probe depth must not ground an airborne snowball');
    world.free();
}
const emptyWorld = new RAPIER.World({ x: 0, y: 0, z: 0 });
assert.equal(probeSnowballGround(emptyWorld, new Vector3(0, 501, 0), up, 0.5, target), false);
emptyWorld.free();

const layeredWorld = new RAPIER.World({ x: 0, y: 0, z: 0 });
for (const height of [510, 520]) {
    layeredWorld.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.1, 20)
        .setTranslation(0, height, 0).setCollisionGroups(0x0001ffff));
}
layeredWorld.step();
assert.ok(probeSnowballGround(layeredWorld, new Vector3(0, 515, 0), up, 3, target));
assert.ok(Math.abs(target.y - 523.1) < 0.02, 'nearest of multiple terrain colliders must support the ball');
layeredWorld.free();

// A finite, almost vertical mountain face ends at the crest. Extending its
// plane with radius / normalUp would launch the ball far above the actual peak.
for (const rotate of [false, true]) {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    const vertices = new Float32Array([
        -1, 430, -20, -1, 430, 20,
        0, 530, -20, 0, 530, 20,
        1, 430, -20, 1, 430, 20,
    ]);
    if (rotate) {
        for (let i = 0; i < vertices.length; i += 3) {
            const x = vertices[i];
            vertices[i] = vertices[i + 1];
            vertices[i + 1] = -x;
        }
    }
    const terrain = world.createCollider(RAPIER.ColliderDesc.trimesh(vertices,
        new Uint32Array([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5]))
        .setCollisionGroups(0x0001ffff));
    world.step();
    for (const radius of [0.5, 3, 6]) {
        const previous = new Vector3();
        for (let frame = 0; frame < 240; frame++) {
            const x = Math.sin(frame * 0.1) * 0.2;
            const candidate = rotate ? new Vector3(520, -x, 0) : new Vector3(x, 520, 0);
            assert.ok(probeSnowballGround(world, candidate, up, radius, target));
            const nearest = terrain.projectPoint(target, false)!;
            const separation = target.distanceTo(nearest.point);
            assert.ok(separation >= radius - 0.002, 'crest must not penetrate the ball');
            assert.ok(separation <= radius + 0.011, 'ball must remain in contact with finite terrain');
            assert.ok(target.length() <= 530 + radius + 0.02, 'steep face must not launch the ball above the peak');
            if (frame > 0) assert.ok(target.distanceTo(previous) < 0.1, 'crest traversal must stay continuous');
            previous.copy(target);
        }
    }
    world.free();
}
console.log('Snowball slopes, finite steep crests, lateral continuity, buried anchors and filters passed.');

const cachedWorld = new RAPIER.World({ x: 0, y: 0, z: 0 });
const support = cachedWorld.createCollider(RAPIER.ColliderDesc.cuboid(10, 1, 10).setTranslation(0, 499, 0).setCollisionGroups(0x0001ffff));
cachedWorld.step();
const probeCache = new GroundProbeCache(), cachedPoint = new Vector3(), exactPoint = new Vector3(), candidate = new Vector3(0, 510, 0);
for (let i = 0; i < 5; i++) {
  const exact = probeSnowballGround(cachedWorld, candidate, up, 2, exactPoint);
  const cached = probeSnowballGround(cachedWorld, candidate, up, 2, cachedPoint, undefined, probeCache);
  assert.equal(cached, exact); assert(cachedPoint.distanceTo(exactPoint) < 1e-9);
  if (i === 1) support.setHalfExtents({ x: 10, y: 3, z: 10 });
  if (i === 2) support.setTranslation({ x: 0, y: 502, z: 0 });
  if (i === 3) { cachedWorld.removeCollider(support, true); cachedWorld.createCollider(RAPIER.ColliderDesc.cuboid(10, 1, 10).setTranslation(0, 495, 0).setCollisionGroups(0x0001ffff)); }
  cachedWorld.step();
}
cachedWorld.free();
console.log('Stationary remote support cache preserves shape, pose and collider replacement invalidation.');
