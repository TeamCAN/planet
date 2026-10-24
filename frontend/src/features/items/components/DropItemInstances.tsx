import { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useItemSpawnStore } from '../stores/useItemSpawnStore';
import { ITEM_COLORS, ITEM_SCALES } from '../constants';
import type { SpawnedItem } from '../types';

const CAPACITY = 256;
interface CachedItem {
  item: SpawnedItem;
  up: THREE.Vector3;
  rotation: THREE.Quaternion;
  color: THREE.Color;
  phase: number;
}

export function DropItemInstances() {
  const cubes = useRef<THREE.InstancedMesh>(null);
  const outlines = useRef<THREE.InstancedMesh>(null);
  const scratch = useRef({
    pose: new THREE.Object3D(), y: new THREE.Vector3(0, 1, 0), spin: new THREE.Quaternion(),
    color: new THREE.Color('white'), hidden: new THREE.Matrix4().makeScale(0, 0, 0),
    source: null as SpawnedItem[] | null, active: [] as CachedItem[],
    cache: new WeakMap<SpawnedItem, CachedItem>(),
  });
  useLayoutEffect(() => {
    for (const mesh of [cubes.current, outlines.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < CAPACITY; i++) {
        mesh.setMatrixAt(i, scratch.current.hidden);
        mesh.setColorAt(i, scratch.current.color);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    scratch.current.source = null;
  }, []);
  useFrame(({ clock }) => {
    if (!cubes.current || !outlines.current) return;
    const state = scratch.current;
    const { pose, y, spin, hidden } = state;
    const items = useItemSpawnStore.getState().items;
    const previousCount = state.active.length;
    const changed = state.source !== items;
    if (changed) {
      state.source = items;
      state.active.length = 0;
      for (const item of items) {
        if (!item.active || state.active.length === CAPACITY) continue;
        let cached = state.cache.get(item);
        if (!cached) {
          let phase = 0;
          for (let i = 0; i < item.id.length; i++) phase = (phase * 31 + item.id.charCodeAt(i)) >>> 0;
          const up = new THREE.Vector3().fromArray(item.up).normalize();
          cached = { item, up, phase: phase % 628 / 100, rotation: new THREE.Quaternion().setFromUnitVectors(y, up), color: new THREE.Color(ITEM_COLORS[item.type]) };
          state.cache.set(item, cached);
        }
        const index = state.active.length;
        state.active.push(cached);
        cubes.current.setColorAt(index, cached.color);
        outlines.current.setColorAt(index, cached.color);
      }
      // 빈 draw도 유지하고 직전에 사용한 슬롯만 숨김 처리
      for (let i = state.active.length; i < previousCount; i++) {
        cubes.current.setMatrixAt(i, hidden);
        outlines.current.setMatrixAt(i, hidden);
      }
    }
    const count = state.active.length;
    if (count === 0 && (!changed || previousCount === 0)) return;
    const time = clock.elapsedTime;
    spin.setFromAxisAngle(y, time * 1.4);
    for (let index = 0; index < count; index++) {
      const { item, up, rotation, phase } = state.active[index];
      pose.position.fromArray(item.position).addScaledVector(up, Math.sin(time * 1.8 + phase) * 0.25);
      pose.quaternion.copy(rotation).multiply(spin);
      pose.scale.setScalar(ITEM_SCALES[item.type]);
      pose.updateMatrix();
      cubes.current.setMatrixAt(index, pose.matrix);
      outlines.current.setMatrixAt(index, pose.matrix);
    }
    for (const mesh of [cubes.current, outlines.current]) {
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, (changed ? Math.max(count, previousCount) : count) * 16);
      mesh.instanceMatrix.needsUpdate = true;
      if (changed && count > 0 && mesh.instanceColor) {
        mesh.instanceColor.clearUpdateRanges();
        mesh.instanceColor.addUpdateRange(0, count * 3);
        mesh.instanceColor.needsUpdate = true;
      }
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
