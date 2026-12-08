import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TerrainSurfaceIndex } from '../features/planet/terrainSurfaceIndex';
import { clipTrailToTerrain, createTrailClipScratch, type TrailVertex } from '../features/snowball/clipTrailToTerrain';

// Two actual render triangles meet at a ridge, with different face normals.
const geometry = new THREE.BufferGeometry();
geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -10, 500, -10, 0, 505, -10, -10, 500, 10,
    -10, 500, 10, 0, 505, -10, 0, 505, 10,
    0, 505, -10, 10, 500, -10, 0, 505, 10,
    0, 505, 10, 10, 500, -10, 10, 500, 10,
], 3));
const terrain = new TerrainSurfaceIndex([geometry]);
const makeVertex = (x: number, z: number, u: number, v: number): TrailVertex => {
    const point = new THREE.Vector3(x, 510, z);
    const sample = terrain.sample(point.x, point.y, point.z, 700);
    assert(sample);
    const normal = new THREE.Vector3().fromArray(sample.normal);
    return {
        position: new THREE.Vector3().fromArray(sample.position).addScaledVector(normal, 0.01),
        normal, u, v, alpha: 1, snowable: 1, born: 1,
        height: 0.01, longitudinal: v,
        triangleRef: sample.triangleRef,
    };
};
const emitted: TrailVertex[][] = [];
const input: [TrailVertex, TrailVertex, TrailVertex] = [
    makeVertex(-2, -1, 0, 0),
    makeVertex(2, -1, 1, 0),
    makeVertex(0.5, 2, 0.5, 1),
];
clipTrailToTerrain(terrain, input, (a, b, c) => emitted.push([a, b, c]));
assert(emitted.length >= 2, 'a ribbon spanning the ridge must be split');
let area = 0;
for (const triangle of emitted) {
    const minX = Math.min(...triangle.map((v) => v.position.x));
    const maxX = Math.max(...triangle.map((v) => v.position.x));
    assert(minX >= -0.01 || maxX <= 0.01, 'no decal face may bridge the terrain ridge');
    const [a, b, c] = triangle.map((v) => v.position);
    area += Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / 2;
    for (const vertex of triangle) {
        const groundY = 505 - Math.abs(vertex.position.x) * 0.5;
        assert(Math.abs(vertex.position.y - groundY) < 0.03,
            'clipped decal vertex must follow its render terrain face');
    }
}
const [a, b, c] = input.map((v) => v.position);
const originalArea = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / 2;
assert(Math.abs(area - originalArea) < 0.02,
    `clipped pieces must cover the original ribbon (${area} vs ${originalArea})`);
console.log('Trail clips to both terrain faces without gaps or a bridging triangle.');

const borrowed = createTrailClipScratch(true);
const serialize = (v: TrailVertex) => ({ ...v, position: v.position.toArray(), normal: v.normal.toArray() });
const copied: ReturnType<typeof serialize>[][] = [];
clipTrailToTerrain(terrain, input, (a, b, c) => copied.push([a, b, c].map(serialize)), borrowed);
assert.deepEqual(copied, emitted.map(triangle => triangle.map(serialize)));
const capacity = borrowed.points.length;
for (let i = 0; i < 100; i++) clipTrailToTerrain(terrain, input, () => undefined, borrowed);
assert.equal(borrowed.points.length, capacity);
console.log('Borrowed clipping matches owned vertices and reuses bounded scratch storage.');
