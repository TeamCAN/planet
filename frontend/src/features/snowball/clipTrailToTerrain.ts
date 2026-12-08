import * as THREE from 'three';
import type { TerrainSurfaceIndex } from '@/features/planet/terrainSurfaceIndex';
import { BiomeId } from '@/features/biome/types';

export interface TrailVertex {
    position: THREE.Vector3;
    normal: THREE.Vector3;
    u: number;
    v: number;
    alpha: number;
    snowable: number;
    born: number;
    height: number;
    longitudinal: number;
    triangleRef: number;
}

interface Point2 { x: number; y: number }

const EPSILON = 1e-7;
const RAY_START_RADIUS = 700;

function emptyVertex(): TrailVertex {
    return { position: new THREE.Vector3(), normal: new THREE.Vector3(), u: 0, v: 0, alpha: 0, snowable: 0, born: 0, height: 0, longitudinal: 0, triangleRef: -1 };
}

export function createTrailClipScratch(borrowOutput = false) {
    return {
        center: new THREE.Vector3(), up: new THREE.Vector3(), reference: new THREE.Vector3(),
        axisX: new THREE.Vector3(), axisY: new THREE.Vector3(), midpoint: new THREE.Vector3(),
        refs: new Set<number>(), borrowOutput,
        ribbon: Array.from({ length: 3 }, () => ({ x: 0, y: 0 })),
        face: Array.from({ length: 3 }, () => ({ x: 0, y: 0 })),
        ground: Array.from({ length: 3 }, () => new THREE.Vector3()),
        coordinates: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] as [[number, number, number], [number, number, number], [number, number, number]],
        polygons: [[], []] as [Point2[], Point2[]], points: [] as Point2[], pointCursor: 0,
        weights: [0, 0, 0] as [number, number, number], faceWeights: [0, 0, 0] as [number, number, number],
        output: [emptyVertex(), emptyVertex(), emptyVertex()],
        sample: { position: [0, 0, 0] as [number, number, number], normal: [0, 0, 0] as [number, number, number], triangleRef: -1,
            biomeId: BiomeId.Snow, biomeWeights: [1, 0, 0, 0] as [number, number, number, number] },
    };
}

function cross(a: Point2, b: Point2, c: Point2): number {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function barycentric(p: Point2, triangle: readonly Point2[], out: [number, number, number]): [number, number, number] {
    const area = cross(triangle[0], triangle[1], triangle[2]);
    if (Math.abs(area) < EPSILON) { out[0] = 1; out[1] = 0; out[2] = 0; return out; }
    const a = cross(p, triangle[1], triangle[2]) / area;
    const b = cross(triangle[0], p, triangle[2]) / area;
    out[0] = a; out[1] = b; out[2] = 1 - a - b; return out;
}

function clipPolygon(polygon: Point2[], edgeA: Point2, edgeB: Point2, winding: number, result: Point2[], scratch: ReturnType<typeof createTrailClipScratch>): Point2[] {
    result.length = 0;
    for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i];
        const b = polygon[(i + 1) % polygon.length];
        const distanceA = cross(edgeA, edgeB, a) * winding;
        const distanceB = cross(edgeA, edgeB, b) * winding;
        if (distanceA >= -EPSILON) result.push(a);
        if ((distanceA < -EPSILON && distanceB > EPSILON)
            || (distanceA > EPSILON && distanceB < -EPSILON)) {
            const t = distanceA / (distanceA - distanceB);
            const point = scratch.points[scratch.pointCursor] ?? (scratch.points[scratch.pointCursor] = { x: 0, y: 0 });
            scratch.pointCursor++;
            point.x = a.x + (b.x - a.x) * t; point.y = a.y + (b.y - a.y) * t;
            result.push(point);
        }
    }
    return result;
}

// 실제 지형 삼각형 경계로 분할하며 borrowOutput은 emit 내부 즉시 복사 전용
export function clipTrailToTerrain(
    terrain: TerrainSurfaceIndex,
    vertices: readonly [TrailVertex, TrailVertex, TrailVertex],
    emit: (a: TrailVertex, b: TrailVertex, c: TrailVertex) => void,
    scratch = createTrailClipScratch(),
): void {
    const center = scratch.center.copy(vertices[0].position)
        .add(vertices[1].position).add(vertices[2].position).multiplyScalar(1 / 3);
    const up = scratch.up.copy(center).normalize();
    const reference = Math.abs(up.y) < 0.9
        ? scratch.reference.set(0, 1, 0) : scratch.reference.set(1, 0, 0);
    const axisX = scratch.axisX.copy(reference).cross(up).normalize();
    const axisY = scratch.axisY.copy(up).cross(axisX);
    const project = (point: THREE.Vector3, out: Point2): Point2 => {
        out.x = point.dot(axisX); out.y = point.dot(axisY); return out;
    };
    const ribbon = scratch.ribbon;
    for (let i = 0; i < 3; i++) project(vertices[i].position, ribbon[i]);
    if (Math.abs(cross(ribbon[0], ribbon[1], ribbon[2])) < EPSILON) return;

    const refs = scratch.refs;
    refs.clear();
    const probe = (point: THREE.Vector3) => {
        const sample = terrain.sampleInto(point.x, point.y, point.z,
            Math.max(RAY_START_RADIUS, point.length() + 2), scratch.sample);
        if (sample) refs.add(sample.triangleRef);
    };
    for (const vertex of vertices) refs.add(vertex.triangleRef);
    if (refs.size > 1) {
        probe(center);
        for (let i = 0; i < 3; i++) {
            probe(scratch.midpoint.copy(vertices[i].position).add(vertices[(i + 1) % 3].position).multiplyScalar(0.5));
        }
    }

    for (const ref of refs) {
        const coordinates = terrain.getTriangleInto(ref, scratch.coordinates);
        if (!coordinates) continue;
        const ground = scratch.ground, face = scratch.face;
        for (let i = 0; i < 3; i++) { ground[i].fromArray(coordinates[i]); project(ground[i], face[i]); }
        scratch.pointCursor = 0;
        const winding = Math.sign(cross(face[0], face[1], face[2]));
        if (!winding) continue;
        let polygon = scratch.polygons[0];
        polygon.length = 0; polygon.push(...ribbon);
        for (let i = 0; i < 3 && polygon.length >= 3; i++) {
            polygon = clipPolygon(polygon, face[i], face[(i + 1) % 3], winding, scratch.polygons[(i + 1) % 2], scratch);
        }
        if (polygon.length < 3) continue;
        const ribbonWinding = cross(ribbon[0], ribbon[1], ribbon[2]);
        const makeVertex = (point: Point2, slot: number): TrailVertex => {
            const out = scratch.borrowOutput ? scratch.output[slot] : emptyVertex();
            const weights = barycentric(point, ribbon, scratch.weights);
            const faceWeights = barycentric(point, face, scratch.faceWeights);
            const position = out.position.copy(ground[0]).multiplyScalar(faceWeights[0])
                .addScaledVector(ground[1], faceWeights[1])
                .addScaledVector(ground[2], faceWeights[2]);
            const normal = out.normal.set(0, 0, 0);
            for (let i = 0; i < 3; i++) normal.addScaledVector(vertices[i].normal, weights[i]);
            normal.normalize();
            const interpolate = (key: 'u' | 'v' | 'alpha' | 'snowable' | 'born' | 'height' | 'longitudinal') =>
                vertices[0][key] * weights[0] + vertices[1][key] * weights[1]
                + vertices[2][key] * weights[2];
            position.addScaledVector(normal, interpolate('height'));
            out.u = interpolate('u'); out.v = interpolate('v');
            out.alpha = interpolate('alpha'); out.snowable = interpolate('snowable');
            out.born = interpolate('born'); out.height = interpolate('height');
            out.longitudinal = interpolate('longitudinal'); out.triangleRef = ref;
            return out;
        };
        for (let i = 1; i + 1 < polygon.length; i++) {
            const clippedArea = cross(polygon[0], polygon[i], polygon[i + 1]);
            if (Math.abs(clippedArea) < EPSILON) continue;
            const a = makeVertex(polygon[0], 0);
            const b = makeVertex(polygon[i], 1);
            const c = makeVertex(polygon[i + 1], 2);
            if (clippedArea * ribbonWinding < 0) emit(a, c, b);
            else emit(a, b, c);
        }
    }
}
