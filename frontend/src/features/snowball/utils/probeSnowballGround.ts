import { type Collider, type RigidBody, type World } from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { planetSettings } from '../../planet/constants';
import { snowballSettings } from '../constants';
import { isCpuFrameProfilerActive, recordCpuCounter, recordCpuSection } from '@/global/utils/cpuFrameProfiler';
import type { GroundProbeCache } from './GroundProbeCache';

const origin = new Vector3();
const up = new Vector3();
const boundsCenter = new Vector3();
const boundsHalfExtents = new Vector3();
const terrainColliders: Collider[] = [];
const terrainColliderHandles = new Set<number>();
const isTerrainCandidate = (collider: { handle: number }) => terrainColliderHandles.has(collider.handle);
const CONTACT_MARGIN = 0.01;

// Return the sphere's supported center, including clearance at slopes and edges.
export function probeSnowballGround(
    world: World,
    candidate: Vector3,
    fallbackUp: Vector3,
    radius: number,
    target: Vector3,
    excludeBody?: RigidBody,
    cache?: GroundProbeCache,
): boolean {
    recordCpuCounter('Ground probe calls', 1);
    const profiling = isCpuFrameProfilerActive();
    const startedAt = profiling ? performance.now() : 0;
    const supported = probeSnowballGroundImpl(world, candidate, fallbackUp, radius, target, excludeBody, cache);
    cache?.remember(supported, target);
    if (profiling) recordCpuSection('Snowball ground probe', performance.now() - startedAt);
    return supported;
}

function probeSnowballGroundImpl(
    world: World,
    candidate: Vector3,
    fallbackUp: Vector3,
    radius: number,
    target: Vector3,
    excludeBody?: RigidBody,
    cache?: GroundProbeCache,
): boolean {
    up.copy(candidate).normalize();
    if (up.lengthSq() < 0.000001) up.copy(fallbackUp);
    const candidateRadius = candidate.length();
    // Use the same outer search envelope as procedural terrain placement. A local
    // lift alone can start below a mountain and miss its outward-facing surface.
    const startRadius = Math.max(
        candidateRadius + snowballSettings.groundProbeUp,
        planetSettings.radius + planetSettings.mountainHeight + 100 + radius,
    );
    origin.copy(up).multiplyScalar(startRadius);
    const distance = startRadius - candidateRadius + snowballSettings.groundProbeDepth;
    boundsCenter.copy(up).multiplyScalar(startRadius - distance / 2);
    boundsHalfExtents.set(Math.abs(up.x), Math.abs(up.y), Math.abs(up.z))
        .multiplyScalar(distance / 2).addScalar(radius + CONTACT_MARGIN);
    terrainColliderHandles.clear();
    terrainColliders.length = 0;
    world.collidersWithAabbIntersectingAabb(boundsCenter, boundsHalfExtents, (collider) => {
        if (!collider.isSensor() && ((collider.collisionGroups() >>> 16) & 1)
            && (!excludeBody || collider.parent()?.handle !== excludeBody.handle)) {
            terrainColliders.push(collider);
            terrainColliderHandles.add(collider.handle);
        }
        return true;
    });
    if (isCpuFrameProfilerActive()) recordCpuCounter('Ground probe colliders', terrainColliderHandles.size);
    const cached = cache?.restore(world, candidate, fallbackUp, radius, excludeBody, terrainColliders, target);
    if (cached !== null && cached !== undefined) { recordCpuCounter('Ground probe cache hits', 1); return cached; }
    if (terrainColliderHandles.size === 0) return false;
    let travelled = 0;
    // Distance to the actual mesh bounds each safe step. Unlike radius / normalUp,
    // this respects finite triangles at mountain crests and cannot extrapolate a
    // steep face into an arbitrarily high support plane.
    for (let iteration = 0; iteration < 256; iteration++) {
        recordCpuCounter('Ground probe iterations', 1);
        const nearest = terrainColliders.length === 1
            ? terrainColliders[0].projectPoint(origin, false)
            : world.projectPoint(origin, false, undefined, undefined,
                undefined, undefined, isTerrainCandidate);
        if (!nearest) return false;
        const nearestDistance = origin.distanceTo(nearest.point);
        const clearance = nearestDistance - radius;
        if (clearance <= CONTACT_MARGIN) {
            // The search must begin outside the terrain.
            if (iteration === 0 && clearance < 0) return false;
            target.copy(origin);
            return true;
        }
        if (travelled >= distance) return false;
        const step = Math.min(clearance, distance - travelled);
        travelled += step;
        origin.copy(up).multiplyScalar(startRadius - travelled);
    }
    return false;
}
