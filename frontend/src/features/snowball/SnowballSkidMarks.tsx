import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Snowball } from '@/core/traits/SnowballRef';
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';
import { createSnowTrailSurfaceMaterial } from './createSnowTrailSurfaceMaterial';
import { BiomeId } from '@/features/biome/types';
import Geometry from '@/features/planet/Geometry';
import { getSharedTerrainSurfaceIndex } from '@/features/planet/terrainSurfaceIndex';
import { planetSettings } from '@/features/planet/constants';
import { cornerOpacityScale } from './snowTrailCorner';
import { clipTrailToTerrain, createTrailClipScratch, type TrailVertex } from './clipTrailToTerrain';
import { isCpuFrameProfilerActive, recordCpuCounter, recordCpuSection, setCpuGauge } from '@/global/utils/cpuFrameProfiler';

const CAPACITY = 1536;
const LIFETIME = 45;
const FADE_SECONDS = 10;
const STEP = 0.2;
const TEXTURE_LENGTH = 18;
const TEXTURE_HEIGHT = 512;
const WIDTH_SEGMENTS = 12;
const ROW_SIZE = WIDTH_SEGMENTS + 1;
// A terrain edge can split one ribbon triangle into several pieces.
const VERTICES_PER_SEGMENT = WIDTH_SEGMENTS * 32;
const TRIANGLES = Array.from({ length: WIDTH_SEGMENTS }, (_, i) =>
    [i, i + 1, ROW_SIZE + i, ROW_SIZE + i, i + 1, ROW_SIZE + i + 1],
).flat();

// Shared spatial field keeps the snow clumps and their shading in the same place.
function snowBank(across: number, distance: number) {
    const along = distance / TEXTURE_LENGTH;
    const sideSeed = across < 0 ? 2.3 : 11.7;
    const packed = grain(sideSeed, along * 12, 16, 12);
    const coarse = grain((across + 1) * 3, along * 24, 8, 24);
    return {
        center: 0.7 + (packed - 0.5) * 0.16 + (coarse - 0.5) * 0.08,
        spread: 0.16 + coarse * 0.1,
        amount: THREE.MathUtils.smoothstep(packed * 0.65 + coarse * 0.35, 0.3, 0.75),
        coarse,
    };
}

// Low, intermittent piles instead of two continuous raised rails.
function snowRimProfile(across: number, distance: number): number {
    const edge = Math.abs(across);
    const bank = snowBank(across, distance);
    const rim = Math.exp(-Math.pow((edge - bank.center) / bank.spread, 2));
    return rim * bank.amount * (1 - THREE.MathUtils.smoothstep(edge, 0.82, 1));
}

function snowShoulderProfile(across: number, distance: number): number {
    const sideSeed = across < 0 ? 3.2 : 12.7;
    return Math.exp(-Math.pow((Math.abs(across) - 0.68) / 0.22, 2))
        * (0.12 + 0.12 * grain(sideSeed + 4.1, distance * 0.32, 16, 1024));
}

// Periodic, smoothly interpolated noise keeps the repeated texture seam-free.
function grain(x: number, y: number, columns: number, rows: number): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const hash = (a: number, b: number) => {
        const n = Math.sin(((a % columns + columns) % columns) * 127.1
            + ((b % rows + rows) % rows) * 311.7) * 43758.5453;
        return n - Math.floor(n);
    };
    const sx = THREE.MathUtils.smoothstep(x - ix, 0, 1);
    const sy = THREE.MathUtils.smoothstep(y - iy, 0, 1);
    return THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(hash(ix, iy), hash(ix + 1, iy), sx),
        THREE.MathUtils.lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), sx), sy,
    );
}

// Ground-conforming ribbon decals: fixed storage and one draw call for the trail.
function createTrail() {
    const clipScratch = createTrailClipScratch(true);
    const terrain = getSharedTerrainSurfaceIndex(new Geometry().snowyPlanetGeometry);
    const geometry = new THREE.BufferGeometry();
    const positions = new THREE.BufferAttribute(new Float32Array(CAPACITY * VERTICES_PER_SEGMENT * 3), 3);
    const normals = new THREE.BufferAttribute(new Float32Array(CAPACITY * VERTICES_PER_SEGMENT * 3), 3);
    const colors = new THREE.BufferAttribute(new Float32Array(CAPACITY * VERTICES_PER_SEGMENT * 4), 4);
    const uv = new THREE.BufferAttribute(new Float32Array(CAPACITY * VERTICES_PER_SEGMENT * 2), 2);
    const born = new THREE.BufferAttribute(new Float32Array(CAPACITY * VERTICES_PER_SEGMENT), 1);
    const indices = new THREE.BufferAttribute(new Uint32Array(CAPACITY * VERTICES_PER_SEGMENT), 1);
    geometry.setAttribute('position', positions);
    geometry.setAttribute('normal', normals);
    geometry.setAttribute('color', colors);
    geometry.setAttribute('uv', uv);
    geometry.setAttribute('aTrailBorn', born);
    geometry.setIndex(indices);
    geometry.setDrawRange(0, 0);

    // Pale groove floor, cool inner-wall shadows and bright displaced-snow rims.
    const pixels = new Uint8Array(128 * TEXTURE_HEIGHT * 4);
    for (let y = 0; y < TEXTURE_HEIGHT; y++) {
        for (let x = 0; x < 128; x++) {
            const u = x / 127;
            const v = y / TEXTURE_HEIGHT;
            const signedAcross = u * 2 - 1;
            const across = Math.abs(signedAcross);
            const bank = snowBank(signedAcross, v * TEXTURE_LENGTH);
            const fine = grain(u * 32, v * 192, 32, 192);
            const edge = across + (bank.coarse - 0.5) * 0.2;
            const feather = (1 - THREE.MathUtils.smoothstep(edge, 0.6, 1.04))
                * (1 - THREE.MathUtils.smoothstep(across, 0.92, 1));
            const innerWall = Math.exp(-Math.pow((across - bank.center + 0.16) / 0.19, 2))
                * bank.amount;
            const rim = snowRimProfile(signedAcross, v * TEXTURE_LENGTH);
            // A broad, soft trough reads as compressed snow without turning the
            // track into a uniformly dark painted stripe.
            const trough = 1 - THREE.MathUtils.smoothstep(across, 0.28, 0.76);
            const wallShade = Math.exp(-Math.pow((across - 0.53) / 0.2, 2))
                * (0.55 + bank.amount * 0.45);
            const crumbs = THREE.MathUtils.smoothstep(grain(u * 18, v * 108, 32, 108), 0.58, 0.82)
                * Math.exp(-Math.pow((across - bank.center) / 0.23, 2));
            const floor = 1 - THREE.MathUtils.smoothstep(across, 0.15, 0.8);
            const compression = 0.34 + 0.14 * floor + 0.18 * innerWall + 0.18 * rim
                + 0.08 * bank.coarse + 0.08 * crumbs;
            const shade = 0.965 - 0.13 * trough - 0.105 * wallShade - 0.055 * innerWall
                + 0.055 * rim + 0.04 * crumbs
                + (bank.coarse - 0.5) * 0.045 + (fine - 0.5) * 0.008;
            pixels.set([
                Math.round(255 * THREE.MathUtils.clamp(shade - 0.045 * innerWall, 0, 1)),
                Math.round(255 * THREE.MathUtils.clamp(shade + 0.015 * innerWall, 0, 1)),
                Math.round(255 * THREE.MathUtils.clamp(shade + 0.075 * innerWall, 0, 1)),
                Math.round(255 * feather * Math.min(1, compression))],
                (y * 128 + x) * 4);
        }
    }
    const texture = new THREE.DataTexture(pixels, 128, TEXTURE_HEIGHT);
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    const { material, time } = createSnowTrailSurfaceMaterial(texture, LIFETIME, FADE_SECONDS);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 2;
    mesh.receiveShadow = true;
    mesh.layers.set(WATER_DEPTH_EXCLUDED_LAYER);
    return {
        mesh, positions, normals, colors, texture, uv, born, indices, terrain, time, clipScratch,
        dirtyGeometrySlots: new Set<number>(), dirtyColorSlots: new Set<number>(),
        dirtyIndexSlots: new Set<number>(), activeSegments: 0,
        cornerSnowable: new Float32Array(ROW_SIZE * 2),
        cornerHeights: new Float32Array(ROW_SIZE * 2),
        cornerRefs: new Float64Array(ROW_SIZE * 2),
        strength: new Float32Array(CAPACITY * VERTICES_PER_SEGMENT),
        longitudinal: new Float32Array(CAPACITY * VERTICES_PER_SEGMENT),
        vertexCounts: new Uint16Array(CAPACITY),
        expiresAt: new Float64Array(CAPACITY).fill(Infinity),
        nextExpirationAt: Infinity,
        sectionOpacity: new Float32Array(ROW_SIZE).fill(1),
        previousOpacity: new Float32Array(ROW_SIZE).fill(1),
        segmentLengths: new Float32Array(CAPACITY),
        connectedSegments: 0,
        travelled: 0, noiseOffset: 0, previousTime: 0, previousStrength: 0,
        cursor: 0, count: 0, previous: new THREE.Vector3(), hasPrevious: false,
        previousHalfWidth: 0,
        connected: false, up: new THREE.Vector3(), side: new THREE.Vector3(),
        direction: new THREE.Vector3(), tangent: new THREE.Vector3(),
        sectionTangent: new THREE.Vector3(), start: new THREE.Vector3(),
        edgeA: new THREE.Vector3(), edgeB: new THREE.Vector3(), faceNormal: new THREE.Vector3(),
        point: new THREE.Vector3(), sectionAdvance: new THREE.Vector3(),
        origin: new THREE.Vector3(), surfacePoint: new THREE.Vector3(),
        surfaceNormal: new THREE.Vector3(), surfaceSide: new THREE.Vector3(),
        corners: Array.from({ length: ROW_SIZE * 2 }, () => new THREE.Vector3()),
        surfaceNormals: Array.from({ length: ROW_SIZE * 2 }, () => new THREE.Vector3()),
    };
}

function refreshIndices(trail: ReturnType<typeof createTrail>) {
    const indices = trail.indices.array as Uint32Array;
    for (const slot of trail.dirtyIndexSlots) {
        const start = slot * VERTICES_PER_SEGMENT;
        indices.fill(0, start, start + VERTICES_PER_SEGMENT);
        for (let vertex = 0; vertex < trail.vertexCounts[slot]; vertex++) {
            indices[start + vertex] = start + vertex;
        }
        trail.indices.addUpdateRange(start, VERTICES_PER_SEGMENT);
    }
    if (trail.dirtyIndexSlots.size > 0) {
        trail.indices.needsUpdate = true;
        trail.dirtyIndexSlots.clear();
    }
    trail.mesh.geometry.setDrawRange(0, trail.count * VERTICES_PER_SEGMENT);
    trail.mesh.visible = trail.activeSegments > 0;
}

function finishCorner(trail: ReturnType<typeof createTrail>, halfWidth: number) {
    // Fade the outgoing end as well as the incoming start. Only visit the recent,
    // connected stretch; never attenuate an older trail across a water/air gap.
    const fadeLength = Math.max(0.6, halfWidth * 1.5);
    let behindEnd = 0;
    for (let back = 0; back < Math.min(trail.connectedSegments, trail.count); back++) {
        const slot = (trail.cursor - 1 - back + CAPACITY) % CAPACITY;
        const length = trail.segmentLengths[slot];
        for (let vertex = 0; vertex < trail.vertexCounts[slot]; vertex++) {
            const index = slot * VERTICES_PER_SEGMENT + vertex;
            const distance = behindEnd + (1 - trail.longitudinal[index]) * length;
            trail.strength[index] *= THREE.MathUtils.smoothstep(distance, 0, fadeLength);
            trail.colors.setW(index, trail.strength[index]);
        }
        trail.dirtyColorSlots.add(slot);
        behindEnd += length;
        if (behindEnd >= fadeLength) break;
    }
    trail.connected = false;
    trail.connectedSegments = 0;
    trail.travelled = 0;
}

export default function SnowballSkidMarks({ snowballRef, enabled, resetKey = 0 }: {
    snowballRef: RefObject<Snowball | null>;
    enabled: boolean;
    resetKey?: number;
}) {
    const group = useRef<THREE.Group>(null);
    const trailRef = useRef<ReturnType<typeof createTrail> | null>(null);

    useEffect(() => {
        const trail = createTrail();
        trailRef.current = trail;
        const parent = group.current;
        parent?.add(trail.mesh);
        return () => {
            parent?.remove(trail.mesh);
            trail.mesh.geometry.dispose();
            trail.mesh.material.dispose();
            trail.texture.dispose();
            trailRef.current = null;
        };
    }, []);

    useLayoutEffect(() => {
        const trail = trailRef.current;
        if (!trail) return;
        // A new life clears the track without allocating/uploading its large buffers again.
        trail.mesh.visible = false;
        trail.mesh.geometry.setDrawRange(0, 0);
        trail.vertexCounts.fill(0);
        trail.expiresAt.fill(Infinity);
        trail.dirtyGeometrySlots.clear();
        trail.dirtyColorSlots.clear();
        trail.dirtyIndexSlots.clear();
        trail.cursor = trail.count = trail.activeSegments = trail.connectedSegments = 0;
        trail.travelled = trail.previousTime = trail.previousStrength = trail.previousHalfWidth = 0;
        trail.hasPrevious = trail.connected = false;
        trail.nextExpirationAt = Infinity;
    }, [resetKey]);

    useFrame(({ clock }) => {
        const profiling = isCpuFrameProfilerActive();
        const startedAt = profiling ? performance.now() : 0;
        const trail = trailRef.current;
        if (!trail) {
            if (profiling) recordCpuSection('Skid marks', performance.now() - startedAt);
            return;
        }
        if (profiling) setCpuGauge('skidTrailSegments', trail.count);
        const now = clock.elapsedTime;
        trail.time.value = now;
        if (now >= trail.nextExpirationAt) {
            let expired = false;
            trail.nextExpirationAt = Infinity;
            for (let slot = 0; slot < trail.count; slot++) {
                if (trail.vertexCounts[slot] === 0) continue;
                if (now >= trail.expiresAt[slot]) {
                    trail.vertexCounts[slot] = 0;
                    trail.activeSegments--;
                    trail.dirtyIndexSlots.add(slot);
                    expired = true;
                } else {
                    trail.nextExpirationAt = Math.min(trail.nextExpirationAt, trail.expiresAt[slot]);
                }
            }
            if (expired) {
                trail.connected = false;
                trail.hasPrevious = false;
                trail.connectedSegments = 0;
                const indexStartedAt = profiling ? performance.now() : 0;
                refreshIndices(trail);
                if (profiling) recordCpuSection('Skid index rebuild', performance.now() - indexStartedAt);
            }
        }

        const ball = snowballRef.current;
        if (!enabled || !ball || ball.isAirborne
            || ball.targetPosition.lengthSq() < 1) {
            trail.hasPrevious = false;
            trail.connected = false;
            if (profiling) recordCpuSection('Skid marks', performance.now() - startedAt);
            return;
        }
        const current = ball.targetPosition;
        if (!trail.hasPrevious) {
            trail.previous.copy(current);
            trail.previousHalfWidth = ball.radius * 0.9;
            trail.hasPrevious = true;
            if (profiling) recordCpuSection('Skid marks', performance.now() - startedAt);
            return;
        }
        const distance = current.distanceTo(trail.previous);
        const stepLength = Math.max(STEP, Math.min(0.8, ball.radius * 0.08));
        if (distance > 8) {
            trail.previous.copy(current);
            trail.connected = false;
            if (profiling) recordCpuSection('Skid marks', performance.now() - startedAt);
            return;
        }
        if (distance < stepLength) {
            if (profiling) recordCpuSection('Skid marks', performance.now() - startedAt);
            return;
        }
        trail.direction.subVectors(current, trail.previous).normalize();
        const steps = Math.ceil(distance / stepLength);
        if (profiling) recordCpuCounter('Skid mark steps', steps);
        const start = trail.start.copy(trail.previous);
        // Match 90% of the snowball diameter, including its soft powder edges.
        // No width cap: growing beyond radius 3 must still widen the new trail.
        const halfWidth = ball.radius * 0.9;
        if (!trail.connected) {
            trail.travelled = 0;
            trail.noiseOffset = Math.abs(current.x * 0.137 + current.y * 0.193 + current.z * 0.173) % 512;
            trail.previousHalfWidth = halfWidth;
            trail.connectedSegments = 0;
        }

        const projectSurface = (center: THREE.Vector3, across: number, width: number,
            distance: number, index: number) => {
            const sideSeed = across < 0 ? 3.2 : 12.7;
            const widthScale = 0.92 + 0.16 * grain(sideSeed, distance * 0.45, 16, 1024);
            const localWidth = width * widthScale;
            const offset = across * localWidth;
            trail.origin.copy(center).addScaledVector(trail.side, offset);
            // Query from outside the mountain. A short physics ray from ball
            // height can start inside the uphill edge or miss the downhill edge.
            // Check each projected point across the ball's full width, not the
            // player's delayed biome state: the ball reaches shorelines first.
            const sampleStartedAt = profiling ? performance.now() : 0;
            const surface = trail.terrain.sample(
                trail.origin.x, trail.origin.y, trail.origin.z,
                Math.max(planetSettings.radius + 150, trail.origin.length() + 2),
            );
            if (profiling) {
                recordCpuSection('Skid terrain samples', performance.now() - sampleStartedAt);
                recordCpuCounter('Skid terrain sample count', 1);
            }
            if (!surface || (surface.biomeId !== BiomeId.Snow
                && surface.biomeId !== BiomeId.Island)) {
                return false;
            }
            trail.surfacePoint.fromArray(surface.position);
            trail.surfaceNormal.fromArray(surface.normal).normalize();
            if (trail.surfacePoint.length() <= planetSettings.radius + planetSettings.seaLevel
                || trail.surfaceNormal.dot(trail.up) <= 0.05) return false;
            trail.cornerSnowable[index] = 1;
            trail.cornerRefs[index] = surface.triangleRef;
            // Lift only the rims; the floor stays above the terrain to avoid clipping.
            // Existing snow carving supplies the depression in the surrounding snow shell.
            const rimHeight = Math.min(0.04, width * 0.035);
            const rim = snowRimProfile(across, distance);
            const softShoulder = snowShoulderProfile(across, distance);
            const relief = (rim + softShoulder) * rimHeight;
            trail.cornerHeights[index] = 0.004 + relief;
            trail.corners[index].copy(trail.surfacePoint)
                .addScaledVector(trail.surfaceNormal, trail.cornerHeights[index]);
            const highProfile = snowRimProfile(across + 0.01, distance)
                + snowShoulderProfile(across + 0.01, distance);
            const lowProfile = snowRimProfile(across - 0.01, distance)
                + snowShoulderProfile(across - 0.01, distance);
            const slope = (highProfile - lowProfile)
                * rimHeight / (0.02 * Math.max(localWidth, 0.001));
            trail.surfaceSide.copy(trail.side).projectOnPlane(trail.surfaceNormal).normalize();
            trail.surfaceNormals[index].copy(trail.surfaceNormal)
                .addScaledVector(trail.surfaceSide, -slope).normalize();
            return true;
        };

        let wrote = false;
        for (let step = trail.connected ? 1 : 0; step <= steps; step++) {
            trail.point.lerpVectors(start, current, step / steps);
            trail.up.copy(trail.point).normalize();
            trail.tangent.copy(trail.direction).projectOnPlane(trail.up).normalize();
            if (trail.tangent.lengthSq() < 0.000001) {
                trail.connected = false;
                continue;
            }
            const sectionWidth = THREE.MathUtils.lerp(trail.previousHalfWidth, halfWidth, step / steps);
            if (trail.connected) {
                trail.sectionTangent.projectOnPlane(trail.up).normalize();
                const angle = trail.sectionTangent.angleTo(trail.tangent);
                if (angle > Math.PI / 3) {
                    finishCorner(trail, sectionWidth);
                } else {
                    // Persist the actual section orientation across frames. A wide
                    // edge must not rotate backward faster than its center advances.
                    const maxAngle = 0.4 * (distance / steps)
                        / Math.max(sectionWidth * 1.08, 0.01);
                    trail.tangent.lerpVectors(trail.sectionTangent, trail.tangent,
                        Math.min(1, maxAngle / Math.max(angle, 0.000001))).normalize();
                }
            }
            trail.side.crossVectors(trail.tangent, trail.up).normalize();
            const sectionDistance = trail.noiseOffset + trail.travelled + (step > 0 ? distance / steps : 0);
            let valid = true;
            for (let column = 0; column < ROW_SIZE; column++) {
                if (!projectSurface(trail.point, column / WIDTH_SEGMENTS * 2 - 1,
                    sectionWidth, sectionDistance, ROW_SIZE + column)) {
                    valid = false;
                    break;
                }
            }
            if (!valid) {
                // Fade the last snow section before breaking the ribbon at a
                // biome boundary. The next snow patch starts with its own fade-in.
                if (trail.connected) finishCorner(trail, sectionWidth);
                else trail.travelled = 0;
                continue;
            }
            if (trail.connected) {
                // Projection onto uneven ground can still fold a cell. Do not
                // submit backward triangles with DoubleSide alpha blending.
                for (let vertex = 0; vertex < TRIANGLES.length; vertex += 3) {
                    const a = trail.corners[TRIANGLES[vertex]];
                    trail.edgeA.subVectors(trail.corners[TRIANGLES[vertex + 1]], a);
                    trail.edgeB.subVectors(trail.corners[TRIANGLES[vertex + 2]], a);
                    if (trail.faceNormal.crossVectors(trail.edgeA, trail.edgeB).dot(trail.up) < -0.000001) {
                        finishCorner(trail, sectionWidth);
                        break;
                    }
                }
            }
            // Measure actual crowding of the projected ribbon rather than fading
            // every turn. Straight sections and the outside edge retain their color.
            for (let column = 0; column < ROW_SIZE; column++) {
                const forwardAdvance = trail.sectionAdvance.subVectors(
                    trail.corners[ROW_SIZE + column], trail.corners[column],
                ).dot(trail.direction);
                trail.sectionOpacity[column] = trail.connected
                    ? cornerOpacityScale(forwardAdvance, distance / steps)
                    : 1;
            }
            if (step > 0 && trail.connected) {
                const slot = trail.cursor;
                const nextDistance = trail.travelled + distance / steps;
                const strength = THREE.MathUtils.smoothstep(nextDistance, 0, Math.max(0.6, halfWidth));
                let vertexCount = 0;
                const cornerVertex = (corner: number): TrailVertex => {
                    const isEnd = corner >= ROW_SIZE;
                    const column = corner % ROW_SIZE;
                    return {
                        position: trail.corners[corner],
                        normal: trail.surfaceNormals[corner],
                        u: column / WIDTH_SEGMENTS,
                        v: (trail.noiseOffset + (isEnd ? nextDistance : trail.travelled)) / TEXTURE_LENGTH,
                        alpha: isEnd
                            ? strength * trail.sectionOpacity[column]
                            : trail.previousStrength * trail.previousOpacity[column],
                        snowable: trail.cornerSnowable[corner],
                        born: isEnd ? now : trail.previousTime,
                        height: trail.cornerHeights[corner],
                        longitudinal: isEnd ? 1 : 0,
                        triangleRef: trail.cornerRefs[corner],
                    };
                };
                const writeVertex = (vertex: TrailVertex) => {
                    const index = slot * VERTICES_PER_SEGMENT + vertexCount++;
                    trail.positions.setXYZ(index, vertex.position.x, vertex.position.y, vertex.position.z);
                    trail.normals.setXYZ(index, vertex.normal.x, vertex.normal.y, vertex.normal.z);
                    trail.strength[index] = vertex.alpha;
                    trail.colors.setXYZW(index, 1, 1, 1, vertex.alpha);
                    trail.uv.setXY(index, vertex.u, vertex.v);
                    trail.born.setX(index, vertex.born);
                    trail.longitudinal[index] = vertex.longitudinal;
                };
                for (let triangle = 0; triangle < TRIANGLES.length; triangle += 3) {
                    const vertices: [TrailVertex, TrailVertex, TrailVertex] = [
                        cornerVertex(TRIANGLES[triangle]),
                        cornerVertex(TRIANGLES[triangle + 1]),
                        cornerVertex(TRIANGLES[triangle + 2]),
                    ];
                    clipTrailToTerrain(trail.terrain, vertices, (a, b, c) => {
                        if (vertexCount + 3 > VERTICES_PER_SEGMENT) return;
                        writeVertex(a);
                        writeVertex(b);
                        writeVertex(c);
                    }, trail.clipScratch);
                }
                for (let vertex = vertexCount; vertex < trail.vertexCounts[slot]; vertex++) {
                    const index = slot * VERTICES_PER_SEGMENT + vertex;
                    trail.colors.setW(index, 0);
                    trail.strength[index] = 0;
                }
                if (trail.vertexCounts[slot] === 0 && vertexCount > 0) trail.activeSegments++;
                else if (trail.vertexCounts[slot] > 0 && vertexCount === 0) trail.activeSegments--;
                trail.vertexCounts[slot] = vertexCount;
                trail.dirtyIndexSlots.add(slot);
                trail.expiresAt[slot] = now + LIFETIME;
                trail.nextExpirationAt = Math.min(trail.nextExpirationAt, trail.expiresAt[slot]);
                trail.dirtyGeometrySlots.add(slot);
                trail.dirtyColorSlots.add(slot);
                trail.travelled = nextDistance;
                trail.previousStrength = strength;
                trail.previousTime = now;
                trail.segmentLengths[slot] = distance / steps;
                trail.connectedSegments = Math.min(CAPACITY, trail.connectedSegments + 1);
                trail.cursor = (slot + 1) % CAPACITY;
                trail.count = Math.min(CAPACITY, trail.count + 1);
                wrote = true;
            }
            // Reuse the previous cross-section at turns so adjacent decals share an edge.
            if (step > 0 || !trail.connected) {
                for (let column = 0; column < ROW_SIZE; column++) {
                    trail.corners[column].copy(trail.corners[ROW_SIZE + column]);
                    trail.surfaceNormals[column].copy(trail.surfaceNormals[ROW_SIZE + column]);
                    trail.cornerHeights[column] = trail.cornerHeights[ROW_SIZE + column];
                    trail.cornerRefs[column] = trail.cornerRefs[ROW_SIZE + column];
                    trail.previousOpacity[column] = trail.sectionOpacity[column];
                    trail.cornerSnowable[column] = trail.cornerSnowable[ROW_SIZE + column];
                }
            }
            if (!trail.connected) {
                trail.previousStrength = 0;
                trail.previousTime = now;
            }
            trail.connected = true;
            trail.sectionTangent.copy(trail.tangent);
        }
        trail.previous.copy(current);
        trail.previousHalfWidth = halfWidth;
        if (trail.dirtyColorSlots.size > 0) {
            for (const slot of trail.dirtyColorSlots) {
                trail.colors.addUpdateRange(slot * VERTICES_PER_SEGMENT * 4, VERTICES_PER_SEGMENT * 4);
            }
            trail.colors.needsUpdate = true;
            trail.dirtyColorSlots.clear();
        }
        if (wrote) {
            for (const attribute of [trail.positions, trail.normals, trail.uv, trail.born]) {
                for (const slot of trail.dirtyGeometrySlots) {
                    attribute.addUpdateRange(slot * VERTICES_PER_SEGMENT * attribute.itemSize,
                        VERTICES_PER_SEGMENT * attribute.itemSize);
                }
                attribute.needsUpdate = true;
            }
            trail.dirtyGeometrySlots.clear();
            const indexStartedAt = profiling ? performance.now() : 0;
            refreshIndices(trail);
            if (profiling) recordCpuSection('Skid index rebuild', performance.now() - indexStartedAt);
        }
        if (profiling) recordCpuSection('Skid marks', performance.now() - startedAt);
    });

    return <group ref={group} name="snowball-skid-marks" userData={{ prepareForGameplay: true }} />;
}
