import assert from 'node:assert/strict';
import { createWorld } from 'koota';
import { BoxGeometry, Group, InstancedMesh, Matrix4, PerspectiveCamera } from 'three';
import { Cullable } from '../core/traits/Cullable';
import { createInstancedCullingTarget, updateCullingSystem } from '../core/systems/updateCullingSystem';
import { withRearViewCulling } from '../features/camera/rearView/withRearViewCulling';
import { beginCpuFrame, finishCpuFrame, setCpuFrameProfilerActive, takeCpuCounterTotals } from '../global/utils/cpuFrameProfiler';

const world = createWorld(), root = new Group(), geometry = new BoxGeometry();
const count = 40_000;
const matrices = Array.from({ length: count }, (_, i) => new Matrix4().makeTranslation(
  (i % 200 - 100) * 2, (Math.floor(i / 200) % 10 - 5) * 2, (Math.floor(i / 2000) - 10) * 10,
));
const meshes = [new InstancedMesh(geometry, undefined, count), new InstancedMesh(geometry, undefined, count)];
root.add(...meshes);
const targets = meshes.map((mesh, i) => createInstancedCullingTarget([mesh], root, matrices, {
  occluderRadius: 0, insideBehavior: 'show', viewRole: i === 0 ? 'main' : 'shadow',
}));
targets.forEach(target => world.spawn(Cullable(target)));
const main = new PerspectiveCamera(75, 1.5, .1, 180);
const rear = new PerspectiveCamera(45, 2, .1, 180); rear.rotation.y = Math.PI;
let shadowChecks = 0;
const enabled = targets[1].isEnabled;
Object.assign(targets[1], { isEnabled: () => { shadowChecks++; return enabled(); } });

setCpuFrameProfilerActive(true);
const samples: number[] = [];
for (let frame = 0; frame < 120; frame++) {
  beginCpuFrame();
  const start = performance.now();
  main.position.x = rear.position.x = frame * .001;
  updateCullingSystem(world, main, root);
  const shadowIndices = targets[1].visibleIndices;
  const checksBeforeRear = shadowChecks;
  withRearViewCulling(world, rear, () => {
    assert.equal(shadowChecks, checksBeforeRear, 'Rear view must not recull frozen shadow proxies');
    assert.equal(targets[1].visibleIndices, shadowIndices);
  });
  samples.push(performance.now() - start);
  finishCpuFrame();
  meshes.forEach(mesh => mesh.instanceMatrix.clearUpdateRanges());
}
const counters = Object.fromEntries(takeCpuCounterTotals());
const sorted = samples.slice(10).sort((a, b) => a - b);
console.log(JSON.stringify({ instancesPerTarget: count, frames: samples.length,
  medianMs: sorted[Math.floor(sorted.length / 2)], p95Ms: sorted[Math.floor(sorted.length * .95)], counters }, null, 2));
assert.equal(counters['Culling index queries'], 2, 'Each camera must retain its own padded candidates');
assert.equal(counters['Culling index cache hits'], 238);
setCpuFrameProfilerActive(false);
world.destroy(); geometry.dispose(); meshes.forEach(mesh => mesh.dispose());
