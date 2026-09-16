import { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useItemSpawnStore } from '../stores/useItemSpawnStore';
import { ITEM_COLORS, ITEM_SCALES } from '../constants';

// Matches the server's room cap. Keep both draw calls/materials alive even when empty:
// pickup/drop changes only instance buffers, never the scene's lights or shadow pipelines.
const CAPACITY = 256;
export function DropItemInstances() {
  const cubes = useRef<THREE.InstancedMesh>(null);
  const outlines = useRef<THREE.InstancedMesh>(null);
  const scratch = useRef({
    pose: new THREE.Object3D(), up: new THREE.Vector3(), y: new THREE.Vector3(0, 1, 0),
    spin: new THREE.Quaternion(), color: new THREE.Color(), hidden: new THREE.Matrix4().makeScale(0, 0, 0),
  });
  useLayoutEffect(() => {
    for (const mesh of [cubes.current, outlines.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < CAPACITY; i++) {
        mesh.setMatrixAt(i, scratch.current.hidden);
        mesh.setColorAt(i, scratch.current.color.set('#ffffff'));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }, []);
  useFrame(({ clock }) => {
    if (!cubes.current || !outlines.current) return;
    const { pose, up, y, spin, color, hidden } = scratch.current;
    const time = clock.elapsedTime;
    let index = 0;
    for (const item of useItemSpawnStore.getState().items) {
      if (!item.active || index === CAPACITY) continue;
      up.fromArray(item.up).normalize();
      // Stable phase across compaction/removal of another item.
      let phase = 0;
      for (let i = 0; i < item.id.length; i++) phase = (phase * 31 + item.id.charCodeAt(i)) >>> 0;
      pose.position.fromArray(item.position).addScaledVector(up, Math.sin(time * 1.8 + phase % 628 / 100) * 0.25);
      pose.quaternion.setFromUnitVectors(y, up).multiply(spin.setFromAxisAngle(y, time * 1.4));
      pose.scale.setScalar(ITEM_SCALES[item.type]);
      pose.updateMatrix();
      color.set(ITEM_COLORS[item.type]);
      cubes.current.setMatrixAt(index, pose.matrix);
      outlines.current.setMatrixAt(index, pose.matrix);
      cubes.current.setColorAt(index, color);
      outlines.current.setColorAt(index, color);
      index++;
    }
    for (; index < CAPACITY; index++) {
      cubes.current.setMatrixAt(index, hidden);
      outlines.current.setMatrixAt(index, hidden);
    }
    for (const mesh of [cubes.current, outlines.current]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });
  return <>
    <instancedMesh ref={cubes} args={[undefined, undefined, CAPACITY]} frustumCulled={false}>
      <boxGeometry args={[1.6, 1.6, 1.6]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
    <instancedMesh ref={outlines} args={[undefined, undefined, CAPACITY]} frustumCulled={false}>
      <boxGeometry args={[2, 2, 2]} />
      <meshBasicMaterial wireframe transparent opacity={0.35} toneMapped={false} />
    </instancedMesh>
  </>;
}
