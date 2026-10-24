import { createWaterDepthCandidates } from '../features/planet/waterDepthCandidates';
import { snowProjectionTouchesChunks } from '../features/planet/snow/depth/snowProjectionFootprint';
import { findChunkForSphereUp } from '../features/planet/snow/geometry/IndexedIcosahedron';
import { projectedLodScale, selectSnowLod } from '../features/planet/snow/rendering/screenSpaceLod';
import { updateImpactHillHeight } from '../features/planet/snow/impact/impactHillHeight';
import assert from 'node:assert/strict';
import { Sphere, Vector3, Frustum, Matrix4, PerspectiveCamera, BufferGeometry, Float32BufferAttribute, IcosahedronGeometry, Group, Mesh, MeshBasicMaterial, DoubleSide, Raycaster, Vector2 } from 'three';
import { StaticSphereIndex } from '../global/utils/staticSphereIndex';
import { DirtyRowRefresh } from '../features/planet/snow/depth/DirtyRowRefresh';
import { snowSnapshotDiff } from '../features/network/snowSnapshotDiff';
import { visualAnimationInterval } from '../features/player/visualAnimationLod';

const spheres = Array.from({ length: 4096 }, (_, i) => new Sphere(new Vector3((i % 16) * 7, (Math.floor(i / 16) % 16) * 9, Math.floor(i / 256) * 11), i % 7));
const index = new StaticSphereIndex(spheres, value => value);
const output: Sphere[] = [];
for (let i = 0; i < 100; i++) {
  const query = new Sphere(new Vector3(i * 1.7, i * 0.9, i * 0.7), 2 + i % 20);
  assert.deepEqual(index.query(query.center, query.radius, output), spheres.filter(sphere => sphere.intersectsSphere(query)));
}
index.query(new Vector3(), 5, output);
assert(index.visited < spheres.length / 4);
const queue = new DirtyRowRefresh(32), sampled: number[] = [];
assert.equal(queue.advance(4, row => sampled.push(row), () => 0), false);
assert.deepEqual(sampled, [0, 1, 2, 3]);
queue.invalidate(1, 2);
let complete = false;
for (let frame = 0; frame < 20 && !complete; frame++) complete = queue.advance(4, row => sampled.push(row), () => 0);
assert(complete);
assert.equal(sampled.filter(row => row === 1).length, 2);
const budget = new DirtyRowRefresh(32); let time = 0, rows = 0;
budget.advance(32, () => { rows++; time += 3; }, () => time);
assert.equal(rows, 1);
const bytes = new Uint8Array(200000);
assert.equal(await snowSnapshotDiff(bytes, bytes.slice(), () => 0, () => false), false);
const changed = bytes.slice(); changed[199999] = 1;
assert.equal(await snowSnapshotDiff(bytes, changed, () => 0, () => false), true);
let revision = 0;
setTimeout(() => { revision++; }, 0);
assert.equal(await snowSnapshotDiff(bytes, bytes.slice(), () => revision, () => false), true);
let cancel = false;
setTimeout(() => { cancel = true; }, 0);
assert.equal(await snowSnapshotDiff(bytes, bytes.slice(), () => 0, () => cancel), null);
assert.equal(visualAnimationInterval(0), 0);
assert.equal(visualAnimationInterval(61 ** 2), 1 / 30);
assert.equal(visualAnimationInterval(121 ** 2), 1 / 15);
console.log('Spatial index equivalence, dirty-row latest-wins/budget, snapshot cancellation/revision and animation LOD passed.');

const camera = new PerspectiveCamera(60, 1, 0.1, 500);
for (let i = 0; i < 100; i++) {
  camera.position.set(i, i / 2, 200); camera.lookAt(40, 40, 40); camera.updateMatrixWorld();
  const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  assert.deepEqual(index.queryFrustum(frustum, output), spheres.filter(sphere => frustum.intersectsSphere(sphere)));
}
assert(Math.abs(projectedLodScale(1080, 60) - 1) < 1e-10);
assert(projectedLodScale(1080, 30) > 1);
assert.equal(selectSnowLod(380, 1, [360, 720, 900], 0), 0);
assert.equal(selectSnowLod(420, 1, [360, 720, 900], 0), 1);
assert.equal(selectSnowLod(950, 2, [360, 720, 900], 0), -1);
const hill = new BufferGeometry();
hill.setAttribute('position', new Float32BufferAttribute([0, 501, 0, 0, 0, 502, 503, 0, 0], 3));
hill.setAttribute('aImpactHeight', new Float32BufferAttribute([1, 2, 3], 1));
const positions = hill.getAttribute('position');
updateImpactHillHeight(hill, 4);
assert.equal(hill.getAttribute('position'), positions);
assert.equal(positions.getY(0), 504); assert.equal(positions.getZ(1), 508); assert.equal(positions.getX(2), 512);
updateImpactHillHeight(hill, 1);
assert.deepEqual(Array.from(positions.array), [0, 501, 0, 0, 0, 502, 503, 0, 0]);
assert(hill.boundingSphere && hill.boundingBox);
hill.dispose();
console.log('Frustum index equivalence, screen LOD hysteresis and height-only geometry reuse passed.');

for (let face = 0; face < 20; face++) {
  const center = spheres[face].center.clone().normalize().multiplyScalar(500);
  const up = center.clone().normalize(), right = new Vector3().crossVectors(up, Math.abs(up.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize();
  const tangent = new Vector3().crossVectors(up, right);
  for (let x = -150; x <= 150; x += 10) for (let y = -150; y <= 150; y += 10) {
    const point = center.clone().addScaledVector(right, x).addScaledVector(tangent, y);
    const id = findChunkForSphereUp(point.x, point.y, point.z, new Float32Array(3));
    assert(snowProjectionTouchesChunks(center, 150, [id]), 'Projection footprint must preserve every sampled face');
  }
}
console.log('Conservative snow projection footprint preserves all sampled chunk faces.');

const planet = new IcosahedronGeometry(500, 3), material = new MeshBasicMaterial({ side: DoubleSide }), depthRoot = new Group();
const attributes = planet.getAttribute('position'), pieces: BufferGeometry[] = [];
for (let start = 0; start < attributes.count; start += 9) {
  const piece = new BufferGeometry(); piece.setAttribute('position', new Float32BufferAttribute(attributes.array.slice(start * 3, (start + 9) * 3), 3));
  pieces.push(piece); depthRoot.add(new Mesh(piece, material));
}
const selectDepth = createWaterDepthCandidates(depthRoot, pieces), raycaster = new Raycaster();
const waterCamera = new PerspectiveCamera(60, 1, 0.1, 3000); let reduced = false;
for (let pose = 0; pose < 40; pose++) {
  const angle = pose * 0.37, distance = pose % 4 === 0 ? 200 : 510 + pose * 20;
  waterCamera.position.set(Math.cos(angle) * distance, Math.sin(angle) * distance, distance * 0.3); waterCamera.lookAt(0, 0, 0); waterCamera.updateMatrixWorld();
  depthRoot.rotation.y = pose * 0.07; depthRoot.updateMatrixWorld(true);
  const selected = selectDepth(waterCamera); reduced ||= selected < pieces.length;
  for (let x = -0.8; x <= 0.8; x += 0.2) for (let y = -0.8; y <= 0.8; y += 0.2) {
    raycaster.setFromCamera(new Vector2(x, y), waterCamera);
    const baseline = raycaster.intersectObjects(depthRoot.children, false)[0];
    const culled = raycaster.intersectObjects(depthRoot.children.filter(mesh => mesh.visible), false)[0];
    assert.equal(Boolean(culled), Boolean(baseline));
    if (baseline && culled) assert(Math.abs(baseline.distance - culled.distance) < 1e-7);
  }
}
assert(reduced, 'Water depth hierarchy must reduce candidates for some outside views');
pieces[0].getAttribute('position').needsUpdate = true;
assert.equal(selectDepth(waterCamera), pieces.length, 'Any topology change must invalidate the shared occluding core');
planet.dispose(); pieces.forEach(piece => piece.dispose()); material.dispose();
console.log('Water depth horizon preserves exact nearest surfaces across 40 inside/outside/root-rotation poses.');
