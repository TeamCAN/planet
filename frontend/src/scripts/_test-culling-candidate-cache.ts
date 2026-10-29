import assert from 'node:assert/strict';
import { beginCpuFrame, finishCpuFrame, setCpuFrameProfilerActive, takeCpuCounterTotals } from '../global/utils/cpuFrameProfiler';
import { createWorld } from 'koota';
import { BoxGeometry, Frustum, Group, InstancedMesh, Matrix4, PerspectiveCamera, Sphere, WebGPUCoordinateSystem, WebGLCoordinateSystem } from 'three';
import { Cullable } from '../core/traits/Cullable';
import { applyVisibleInstances, createInstancedCullingTarget, updateCullingSystem } from '../core/systems/updateCullingSystem';
import { withRearViewCulling } from '../features/camera/rearView/withRearViewCulling';
for (const coordinateSystem of [WebGLCoordinateSystem, WebGPUCoordinateSystem]) {
  const world = createWorld(), root = new Group(), geometry = new BoxGeometry();
  const mesh = new InstancedMesh(geometry, undefined, 240); root.add(mesh);
  const matrices = Array.from({ length: 240 }, (_, i) => new Matrix4().makeTranslation((i % 12 - 6) * 5, (Math.floor(i / 12) % 5 - 2) * 4, -10 - Math.floor(i / 60) * 30));
  matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
  const target = createInstancedCullingTarget([mesh], root, matrices, { occluderRadius: 0, insideBehavior: 'show', viewRole: 'main' });
  world.spawn(Cullable(target));
  const camera = new PerspectiveCamera(70, 1.5, .1, 180); camera.coordinateSystem = coordinateSystem;
  const rear = new PerspectiveCamera(45, 2, .1, 180); rear.coordinateSystem = coordinateSystem;
  const frustum = new Frustum(), projection = new Matrix4(), sphere = new Sphere();
  setCpuFrameProfilerActive(true);
  for (let frame = 0; frame < 160; frame++) {
    beginCpuFrame();
    camera.position.set(Math.sin(frame * .02) * 4, 0, frame < 100 ? frame * .025 : 20);
    camera.rotation.y = frame * .002;
    if (frame === 80) { camera.fov = 95; camera.updateProjectionMatrix(); }
    if (frame === 120) { root.rotation.y = .4; root.updateWorldMatrix(true, true); }
    updateCullingSystem(world, camera, root);
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projection, coordinateSystem, camera.reversedDepth);
    finishCpuFrame();
    const expected = target.instances.flatMap((instance, i) => frustum.intersectsSphere(sphere.copy(instance.localBoundingSphere).applyMatrix4(root.matrixWorld)) ? [i] : []);
    assert.deepEqual(target.visibleIndices, expected, `Exact visibility differs at frame ${frame}, coordinateSystem ${coordinateSystem}`);
    rear.position.copy(camera.position);
    rear.rotation.y = camera.rotation.y + Math.PI;
    if (frame === 60) { rear.fov = 80; rear.updateProjectionMatrix(); }
    const render = () => withRearViewCulling(world, rear, () => {
      projection.multiplyMatrices(rear.projectionMatrix, rear.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projection, coordinateSystem, rear.reversedDepth);
      const rearExpected = target.instances.flatMap((instance, i) => frustum.intersectsSphere(sphere.copy(instance.localBoundingSphere).applyMatrix4(root.matrixWorld)) ? [i] : []);
      assert.deepEqual(target.visibleIndices, rearExpected, `Rear visibility differs at frame ${frame}`);
      if (frame === 90) throw new Error('rear failure');
    });
    if (frame === 90) assert.throws(render, /rear failure/); else render();
    assert.deepEqual(target.visibleIndices, expected, 'Main visibility must survive rear rendering and failures');
  }
  assert((takeCpuCounterTotals().get('Culling index cache hits') ?? 0) > 0, 'Moving cameras must actually reuse candidates');
  setCpuFrameProfilerActive(false);
  applyVisibleInstances(target, [0, 1, 2, 3]); mesh.instanceMatrix.clearUpdateRanges();
  const version = mesh.instanceMatrix.version;
  applyVisibleInstances(target, [0, 1]);
  assert.equal(mesh.count, 2); assert.equal(mesh.instanceMatrix.version, version, 'Count-only shrink must not upload matrices');
  applyVisibleInstances(target, [0, 4]);
  assert.deepEqual(mesh.instanceMatrix.updateRanges, [{ start: 16, count: 16 }]);
  const matrix = new Matrix4(); mesh.getMatrixAt(1, matrix); assert(matrix.equals(matrices[4]));
  world.destroy(); geometry.dispose(); mesh.dispose();
}
console.log('Conservative candidate reuse equals exact visibility across motion/projection/root changes; changed-slot uploads passed');
