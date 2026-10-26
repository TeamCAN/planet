import { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useItemSpawnStore } from '../stores/useItemSpawnStore';
import { ITEM_COLORS, ITEM_SCALES } from '../constants';

// Matches the server's room cap. Keep every draw call/material alive even when empty:
// pickup/drop changes only instance buffers, never the scene's lights or shadow pipelines.
const CAPACITY = 256;
// 수류탄 팩은 경험치 상자와 헷갈리지 않게 수류탄 모양(몸통 + 뇌관 + 고리)으로 따로 그린다.
const GRENADE_CAPACITY = 32;
const GRENADE_CAP_COLOR = '#ffb020';
const RING_FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);

function hideAll(mesh: THREE.InstancedMesh, capacity: number, hidden: THREE.Matrix4, color: THREE.Color) {
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < capacity; i++) {
    mesh.setMatrixAt(i, hidden);
    mesh.setColorAt(i, color.set('#ffffff'));
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

export function DropItemInstances() {
  const cubes = useRef<THREE.InstancedMesh>(null);
  const outlines = useRef<THREE.InstancedMesh>(null);
  const grenadeBodies = useRef<THREE.InstancedMesh>(null);
  const grenadeCaps = useRef<THREE.InstancedMesh>(null);
  const grenadeRings = useRef<THREE.InstancedMesh>(null);
  const scratch = useRef({
    pose: new THREE.Object3D(), part: new THREE.Object3D(), up: new THREE.Vector3(), y: new THREE.Vector3(0, 1, 0),
    spin: new THREE.Quaternion(), color: new THREE.Color(), hidden: new THREE.Matrix4().makeScale(0, 0, 0),
  });
  useLayoutEffect(() => {
    const { hidden, color } = scratch.current;
    for (const mesh of [cubes.current, outlines.current]) if (mesh) hideAll(mesh, CAPACITY, hidden, color);
    for (const mesh of [grenadeBodies.current, grenadeCaps.current, grenadeRings.current]) if (mesh) hideAll(mesh, GRENADE_CAPACITY, hidden, color);
  }, []);
  useFrame(({ clock }) => {
    if (!cubes.current || !outlines.current || !grenadeBodies.current || !grenadeCaps.current || !grenadeRings.current) return;
    const { pose, part, up, y, spin, color, hidden } = scratch.current;
    const time = clock.elapsedTime;
    let index = 0, grenades = 0;
    for (const item of useItemSpawnStore.getState().items) {
      if (!item.active) continue;
      const grenade = item.type === 'GRENADE_PACK';
      if (grenade ? grenades === GRENADE_CAPACITY : index === CAPACITY) continue;
      up.fromArray(item.up).normalize();
      // Stable phase across compaction/removal of another item.
      let phase = 0;
      for (let i = 0; i < item.id.length; i++) phase = (phase * 31 + item.id.charCodeAt(i)) >>> 0;
      pose.position.fromArray(item.position).addScaledVector(up, Math.sin(time * 1.8 + phase % 628 / 100) * 0.25);
      pose.quaternion.setFromUnitVectors(y, up).multiply(spin.setFromAxisAngle(y, time * 1.4));
      pose.scale.setScalar(ITEM_SCALES[item.type]);
      pose.updateMatrix();
      if (grenade) {
        grenadeBodies.current.setMatrixAt(grenades, pose.matrix);
        grenadeBodies.current.setColorAt(grenades, color.set(ITEM_COLORS.GRENADE_PACK));
        // 뇌관은 몸통 위쪽에 붙는다.
        part.position.set(0, 1.05, 0); part.quaternion.identity(); part.scale.setScalar(1);
        part.updateMatrix(); part.matrix.premultiply(pose.matrix);
        grenadeCaps.current.setMatrixAt(grenades, part.matrix);
        grenadeCaps.current.setColorAt(grenades, color.set(GRENADE_CAP_COLOR));
        // 바닥에 눕힌 고리가 천천히 맥동해 멀리서도 눈에 띈다.
        part.position.set(0, -0.2, 0); part.quaternion.copy(RING_FLAT);
        part.scale.setScalar(1 + Math.sin(time * 4 + phase) * 0.08);
        part.updateMatrix(); part.matrix.premultiply(pose.matrix);
        grenadeRings.current.setMatrixAt(grenades, part.matrix);
        grenadeRings.current.setColorAt(grenades, color.set(GRENADE_CAP_COLOR));
        grenades++;
        continue;
      }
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
    for (; grenades < GRENADE_CAPACITY; grenades++) {
      grenadeBodies.current.setMatrixAt(grenades, hidden);
      grenadeCaps.current.setMatrixAt(grenades, hidden);
      grenadeRings.current.setMatrixAt(grenades, hidden);
    }
    for (const mesh of [cubes.current, outlines.current, grenadeBodies.current, grenadeCaps.current, grenadeRings.current]) {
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
    <instancedMesh ref={grenadeBodies} args={[undefined, undefined, GRENADE_CAPACITY]} frustumCulled={false}>
      {/* 세로로 조금 긴 달걀형 몸통 */}
      <sphereGeometry args={[0.8, 14, 10]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
    <instancedMesh ref={grenadeCaps} args={[undefined, undefined, GRENADE_CAPACITY]} frustumCulled={false}>
      <cylinderGeometry args={[0.32, 0.38, 0.45, 10]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
    <instancedMesh ref={grenadeRings} args={[undefined, undefined, GRENADE_CAPACITY]} frustumCulled={false}>
      <torusGeometry args={[1.5, 0.07, 6, 28]} />
      <meshBasicMaterial transparent opacity={0.8} toneMapped={false} />
    </instancedMesh>
  </>;
}
