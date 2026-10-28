import { createRoot, extend } from '@react-three/fiber';
import { WorldProvider } from 'koota/react';
import { createWorld } from 'koota';
import { ConvexPolyhedron } from '@dimforge/rapier3d-compat';
import * as THREE from 'three/webgpu';
import EmberVegetation from '../features/planet/ember/EmberVegetation';
import { ObjectColliderRegistrationContext, type ObjectColliderDefinition } from '../features/planet/objects/rendering/ObjectColliderStreamingContext';

/** Export the same seeded placements, scales, rotations and convex hulls used by gameplay. */
export async function exportEmberRocks() {
  extend({ Group: THREE.Group, InstancedMesh: THREE.InstancedMesh });
  const world = createWorld();
  const canvas = document.createElement('canvas'); document.body.append(canvas);
  const renderer = new THREE.WebGPURenderer({ canvas, forceWebGL: true }); await renderer.init();
  const root = createRoot(canvas);
  await root.configure({ gl: renderer, frameloop: 'never', size: { width: 16, height: 16, top: 0, left: 0 } });
  const definitions = new Set<ObjectColliderDefinition>();
  const register = (items: readonly ObjectColliderDefinition[]) => {
    items.forEach(item => definitions.add(item));
    return () => items.forEach(item => definitions.delete(item));
  };
  try {
    root.render(<WorldProvider world={world}><ObjectColliderRegistrationContext.Provider value={register}>
      <EmberVegetation />
    </ObjectColliderRegistrationContext.Provider></WorldProvider>);
    const started = performance.now();
    while (definitions.size === 0) {
      if (performance.now() - started > 30000) throw new Error('Ember collider registration timed out');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const rocks = [];
    for (const definition of definitions) {
      const descriptor = definition.descriptor();
      if (!(descriptor.shape instanceof ConvexPolyhedron)) continue;
      const shape = descriptor.shape;
      if (!shape.indices) throw new Error('Rock hull needs triangle indices');
      const rotation = new THREE.Quaternion().copy(descriptor.rotation);
      const vertices = Array.from({ length: shape.vertices.length / 3 }, (_, index) =>
        new THREE.Vector3().fromArray(shape.vertices, index * 3).applyQuaternion(rotation).add(descriptor.translation));
      const center = vertices.reduce((sum, point) => sum.add(point), new THREE.Vector3()).divideScalar(vertices.length);
      const planes: number[][] = [];
      for (let i = 0; i < shape.indices.length; i += 3) {
        const a = vertices[shape.indices[i]], b = vertices[shape.indices[i + 1]], c = vertices[shape.indices[i + 2]];
        const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
        if (normal.lengthSq() < .5) throw new Error('Degenerate rock hull face');
        if (normal.dot(center.clone().sub(a)) > 0) normal.negate();
        planes.push([...normal.toArray(), normal.dot(a)]);
      }
      rocks.push({ id: definition.id, center: center.toArray(), radius: Math.max(...vertices.map(point => point.distanceTo(center))), planes });
    }
    if (!rocks.length) throw new Error('No Ember rock hulls were exported');
    return rocks.sort((a, b) => (a.id ?? '').localeCompare(b.id ?? ''));
  } finally {
    root.unmount(); await new Promise(resolve => setTimeout(resolve, 600));
    renderer.dispose(); canvas.remove(); world.destroy();
  }
}
