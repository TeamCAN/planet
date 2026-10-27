import { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useItemSpawnStore } from '../stores/useItemSpawnStore';
import { ITEM_COLORS, ITEM_SCALES } from '../constants';
import type { SpawnedItem } from '../types';

const CAPACITY = 256;
const GRENADE_CAPACITY = 32;
const GRENADE_CAP_COLOR = new THREE.Color('#ffb020');
const RING_FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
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
  const grenadeBodies = useRef<THREE.InstancedMesh>(null);
  const grenadeCaps = useRef<THREE.InstancedMesh>(null);
  const grenadeRings = useRef<THREE.InstancedMesh>(null);
  const scratch = useRef({
    pose: new THREE.Object3D(), part: new THREE.Object3D(), y: new THREE.Vector3(0, 1, 0), spin: new THREE.Quaternion(),
    color: new THREE.Color('white'), hidden: new THREE.Matrix4().makeScale(0, 0, 0),
    source: null as SpawnedItem[] | null, active: [] as CachedItem[], grenades: [] as CachedItem[],
    cache: new WeakMap<SpawnedItem, CachedItem>(),
  });
  useLayoutEffect(() => {
    for (const mesh of [cubes.current, outlines.current, grenadeBodies.current, grenadeCaps.current, grenadeRings.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < mesh.count; i++) {
        mesh.setMatrixAt(i, scratch.current.hidden);
        mesh.setColorAt(i, scratch.current.color);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    scratch.current.source = null;
  }, []);
  useFrame(({ clock }) => {
    if (!cubes.current || !outlines.current || !grenadeBodies.current || !grenadeCaps.current || !grenadeRings.current) return;
    const state = scratch.current;
    const { pose, part, y, spin, hidden } = state;
    const items = useItemSpawnStore.getState().items;
    const previousCount = state.active.length;
    const previousGrenades = state.grenades.length;
    const changed = state.source !== items;
    if (changed) {
      state.source = items;
      state.active.length = 0;
      state.grenades.length = 0;
      for (const item of items) {
        if (!item.active) continue;
        const grenade = item.type === 'GRENADE_PACK';
        const group = grenade ? state.grenades : state.active;
        if (group.length === (grenade ? GRENADE_CAPACITY : CAPACITY)) continue;
        let cached = state.cache.get(item);
        if (!cached) {
          let phase = 0;
          for (let i = 0; i < item.id.length; i++) phase = (phase * 31 + item.id.charCodeAt(i)) >>> 0;
          const up = new THREE.Vector3().fromArray(item.up).normalize();
          cached = { item, up, phase: phase % 628 / 100, rotation: new THREE.Quaternion().setFromUnitVectors(y, up), color: new THREE.Color(ITEM_COLORS[item.type]) };
          state.cache.set(item, cached);
        }
        const index = group.length;
        group.push(cached);
        if (grenade) {
          grenadeBodies.current.setColorAt(index, cached.color);
          grenadeCaps.current.setColorAt(index, GRENADE_CAP_COLOR);
          grenadeRings.current.setColorAt(index, GRENADE_CAP_COLOR);
        } else {
          cubes.current.setColorAt(index, cached.color);
          outlines.current.setColorAt(index, cached.color);
        }
      }
      // 빈 draw도 유지하고 직전에 사용한 슬롯만 숨김 처리
      for (let i = state.active.length; i < previousCount; i++) {
        cubes.current.setMatrixAt(i, hidden);
        outlines.current.setMatrixAt(i, hidden);
      }
      for (let i = state.grenades.length; i < previousGrenades; i++) {
        grenadeBodies.current.setMatrixAt(i, hidden);
        grenadeCaps.current.setMatrixAt(i, hidden);
        grenadeRings.current.setMatrixAt(i, hidden);
      }
    }
    const count = state.active.length;
    const grenades = state.grenades.length;
    if (count + grenades === 0 && (!changed || previousCount + previousGrenades === 0)) return;
    const time = clock.elapsedTime;
    spin.setFromAxisAngle(y, time * 1.4);
    const setPose = ({ item, up, rotation, phase }: CachedItem) => {
      pose.position.fromArray(item.position).addScaledVector(up, Math.sin(time * 1.8 + phase) * 0.25);
      pose.quaternion.copy(rotation).multiply(spin);
      pose.scale.setScalar(ITEM_SCALES[item.type]);
      pose.updateMatrix();
    };
    for (let index = 0; index < count; index++) {
      setPose(state.active[index]);
      cubes.current.setMatrixAt(index, pose.matrix);
      outlines.current.setMatrixAt(index, pose.matrix);
    }
    for (let index = 0; index < grenades; index++) {
      const cached = state.grenades[index];
      setPose(cached);
      grenadeBodies.current.setMatrixAt(index, pose.matrix);
      part.position.set(0, 1.05, 0); part.quaternion.identity(); part.scale.setScalar(1);
      part.updateMatrix(); part.matrix.premultiply(pose.matrix);
      grenadeCaps.current.setMatrixAt(index, part.matrix);
      part.position.set(0, -0.2, 0); part.quaternion.copy(RING_FLAT);
      part.scale.setScalar(1 + Math.sin(time * 4 + cached.phase) * 0.08);
      part.updateMatrix(); part.matrix.premultiply(pose.matrix);
      grenadeRings.current.setMatrixAt(index, part.matrix);
    }
    for (const mesh of [cubes.current, outlines.current, grenadeBodies.current, grenadeCaps.current, grenadeRings.current]) {
      const grenade = mesh === grenadeBodies.current || mesh === grenadeCaps.current || mesh === grenadeRings.current;
      const current = grenade ? grenades : count;
      const previous = grenade ? previousGrenades : previousCount;
      const updated = changed ? Math.max(current, previous) : current;
      if (updated === 0) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, updated * 16);
      mesh.instanceMatrix.needsUpdate = true;
      if (changed && current > 0 && mesh.instanceColor) {
        mesh.instanceColor.clearUpdateRanges();
        mesh.instanceColor.addUpdateRange(0, current * 3);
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
