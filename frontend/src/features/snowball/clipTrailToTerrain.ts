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

export function createTrailClipScratch() {
    return {
        center: new THREE.Vector3(), up: new THREE.Vector3(), reference: new THREE.Vector3(),
        axisX: new THREE.Vector3(), axisY: new THREE.Vector3(), midpoint: new THREE.Vector3(),
        refs: new Set<number>(),
        sample: { position: [0, 0, 0] as [number, number, number], normal: [0, 0, 0] as [number, number, number], triangleRef: -1,
            biomeId: BiomeId.Snow, biomeWeights: [1, 0, 0, 0] as [number, number, number, number] },
    };
}

function cross(a: Point2, b: Point2, c: Point2): number {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function barycentric(p: Point2, triangle: readonly Point2[]): [number, number, number] {
    const area = cross(triangle[0], triangle[1], triangle[2]);
    if (Math.abs(area) < EPSILON) return [1, 0, 0];
    const a = cross(p, triangle[1], triangle[2]) / area;
    const b = cross(triangle[0], p, triangle[2]) / area;
    return [a, b, 1 - a - b];
}

function clipPolygon(polygon: Point2[], edgeA: Point2, edgeB: Point2, winding: number): Point2[] {
    const result: Point2[] = [];
    for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i];
        const b = polygon[(i + 1) % polygon.length];
        const distanceA = cross(edgeA, edgeB, a) * winding;
        const distanceB = cross(edgeA, edgeB, b) * winding;
        if (distanceA >= -EPSILON) result.push(a);
        if ((distanceA < -EPSILON && distanceB > EPSILON)
            || (distanceA > EPSILON && distanceB < -EPSILON)) {
            const t = distanceA / (distanceA - distanceB);
            result.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        }
    }
    return result;
}

/** Split a ribbon triangle along the exact triangles of Geometry.snowyPlanetGeometry. */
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
    const project = (point: THREE.Vector3): Point2 => ({
        x: point.dot(axisX), y: point.dot(axisY),
    });
    const ribbon = vertices.map((vertex) => project(vertex.position));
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
        const coordinates = terrain.getTriangle(ref);
        if (!coordinates) continue;
        const ground = coordinates.map((coordinate) => new THREE.Vector3(...coordinate));
        const face = ground.map(project);
        const winding = Math.sign(cross(face[0], face[1], face[2]));
        if (!winding) continue;
        let polygon: Point2[] = ribbon.slice();
        for (let i = 0; i < 3 && polygon.length >= 3; i++) {
            polygon = clipPolygon(polygon, face[i], face[(i + 1) % 3], winding);
        }
        if (polygon.length < 3) continue;
        const ribbonWinding = cross(ribbon[0], ribbon[1], ribbon[2]);
        const makeVertex = (point: Point2): TrailVertex => {
            const weights = barycentric(point, ribbon);
            const faceWeights = barycentric(point, face);
            const position = ground[0].clone().multiplyScalar(faceWeights[0])
                .addScaledVector(ground[1], faceWeights[1])
                .addScaledVector(ground[2], faceWeights[2]);
            const normal = new THREE.Vector3();
            for (let i = 0; i < 3; i++) normal.addScaledVector(vertices[i].normal, weights[i]);
            normal.normalize();
            const interpolate = (key: 'u' | 'v' | 'alpha' | 'snowable' | 'born' | 'height' | 'longitudinal') =>
                vertices[0][key] * weights[0] + vertices[1][key] * weights[1]
                + vertices[2][key] * weights[2];
            position.addScaledVector(normal, interpolate('height'));
            return {
                position, normal,
                u: interpolate('u'), v: interpolate('v'),
                alpha: interpolate('alpha'), snowable: interpolate('snowable'),
                born: interpolate('born'), height: interpolate('height'),
                longitudinal: interpolate('longitudinal'),
                triangleRef: ref,
            };
        };
        for (let i = 1; i + 1 < polygon.length; i++) {
            const clippedArea = cross(polygon[0], polygon[i], polygon[i + 1]);
            if (Math.abs(clippedArea) < EPSILON) continue;
            const a = makeVertex(polygon[0]);
            const b = makeVertex(polygon[i]);
            const c = makeVertex(polygon[i + 1]);
            if (clippedArea * ribbonWinding < 0) emit(a, c, b);
            else emit(a, b, c);
        }
    }
}
