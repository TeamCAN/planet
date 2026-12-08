import { useCallback, useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useItemSpawnStore } from '../stores/useItemSpawnStore';
import { ITEM_COLORS, ITEM_SCALES } from '../constants';
import type { SpawnedItem } from '../types';
import { ViewVisualFilter, registerViewVisualBatch } from '@/features/graphic/viewVisualBatches';
import { registerGameplayPreparation, withOnlyPreparationMeshes } from '@/features/graphic/gpuPreparation/gameplayPreparation';
import { compileSceneView } from '@/features/graphic/gpuPreparation/sceneViewPreparation';

const CAPACITY = 256;
const GRENADE_CAPACITY = 32;
const DROP_VIEW_DISTANCE = 240;
const DROP_VIEW_PADDING = 3; // Covers the largest elite cube, grenade ring and bob animation.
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
  const scene = useThree(state => state.scene);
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
    filter: new ViewVisualFilter(), mainCamera: null as THREE.Camera | null, time: 0,
    colors: [] as CachedItem[], grenadeColors: [] as CachedItem[],
  });
  useLayoutEffect(() => {
    for (const mesh of [cubes.current, outlines.current, grenadeBodies.current, grenadeCaps.current, grenadeRings.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setMatrixAt(0, scratch.current.hidden);
      mesh.setColorAt(0, scratch.current.color);
      mesh.count = 0;
      mesh.visible = false;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    scratch.current.source = null;
  }, []);
  const renderView = useCallback((camera: THREE.Camera) => {
    if (!cubes.current || !outlines.current || !grenadeBodies.current || !grenadeCaps.current || !grenadeRings.current) return;
    const state = scratch.current;
    const { pose, part, y, spin } = state;
    const items = useItemSpawnStore.getState().items;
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
        group.push(cached);
      }
    }
    state.filter.begin(camera);
    let count = 0, grenades = 0, colorsChanged = false, grenadeColorsChanged = false;
    const time = state.time;
    spin.setFromAxisAngle(y, time * 1.4);
    const setPose = ({ item, up, rotation, phase }: CachedItem) => {
      pose.position.fromArray(item.position).addScaledVector(up, Math.sin(time * 1.8 + phase) * 0.25);
      pose.quaternion.copy(rotation).multiply(spin);
      pose.scale.setScalar(ITEM_SCALES[item.type]);
      pose.updateMatrix();
    };
    for (const cached of state.active) {
      pose.position.fromArray(cached.item.position);
      if (!state.filter.visible(pose.position, DROP_VIEW_PADDING, DROP_VIEW_DISTANCE)) continue;
      setPose(cached);
      cubes.current.setMatrixAt(count, pose.matrix);
      outlines.current.setMatrixAt(count, pose.matrix);
      if (state.colors[count] !== cached) {
        cubes.current.setColorAt(count, cached.color); outlines.current.setColorAt(count, cached.color);
        state.colors[count] = cached; colorsChanged = true;
      }
      count++;
    }
    for (const cached of state.grenades) {
      pose.position.fromArray(cached.item.position);
      if (!state.filter.visible(pose.position, DROP_VIEW_PADDING, DROP_VIEW_DISTANCE)) continue;
      setPose(cached);
      grenadeBodies.current.setMatrixAt(grenades, pose.matrix);
      part.position.set(0, 1.05, 0); part.quaternion.identity(); part.scale.setScalar(1);
      part.updateMatrix(); part.matrix.premultiply(pose.matrix);
      grenadeCaps.current.setMatrixAt(grenades, part.matrix);
      part.position.set(0, -0.2, 0); part.quaternion.copy(RING_FLAT);
      part.scale.setScalar(1 + Math.sin(time * 4 + cached.phase) * 0.08);
      part.updateMatrix(); part.matrix.premultiply(pose.matrix);
      grenadeRings.current.setMatrixAt(grenades, part.matrix);
      if (state.grenadeColors[grenades] !== cached) {
        grenadeBodies.current.setColorAt(grenades, cached.color);
        grenadeCaps.current.setColorAt(grenades, GRENADE_CAP_COLOR); grenadeRings.current.setColorAt(grenades, GRENADE_CAP_COLOR);
        state.grenadeColors[grenades] = cached; grenadeColorsChanged = true;
      }
      grenades++;
    }
    state.colors.length = count; state.grenadeColors.length = grenades;
    for (const mesh of [cubes.current, outlines.current, grenadeBodies.current, grenadeCaps.current, grenadeRings.current]) {
      const grenade = mesh === grenadeBodies.current || mesh === grenadeCaps.current || mesh === grenadeRings.current;
      const current = grenade ? grenades : count;
      mesh.count = current;
      mesh.visible = current > 0;
      if (current === 0) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, current * 16);
      mesh.instanceMatrix.needsUpdate = true;
      if ((grenade ? grenadeColorsChanged : colorsChanged) && mesh.instanceColor) {
        mesh.instanceColor.clearUpdateRanges();
        mesh.instanceColor.addUpdateRange(0, current * 3);
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }, []);
  useLayoutEffect(() => registerViewVisualBatch({ renderView, restoreMain: () => {
    if (scratch.current.mainCamera) renderView(scratch.current.mainCamera);
  } }), [renderView]);
  useFrame(({ camera, clock }) => {
    scratch.current.mainCamera = camera; scratch.current.time = clock.elapsedTime; renderView(camera);
  }, .95);
  useLayoutEffect(() => registerGameplayPreparation(scene, async (camera, withView) => {
    const meshes = [cubes.current, outlines.current, grenadeBodies.current, grenadeCaps.current, grenadeRings.current]
      .filter((mesh): mesh is THREE.InstancedMesh => Boolean(mesh));
    let pending: Promise<void> | undefined;
    withView(() => withOnlyPreparationMeshes(scene, meshes, () => {
      const counts = meshes.map(mesh => mesh.count);
      try { meshes.forEach(mesh => { mesh.count = Math.max(1, mesh.count); }); pending = compileSceneView(scene, camera); }
      finally { meshes.forEach((mesh, index) => { mesh.count = counts[index]; }); }
    }));
    await pending;
  }), [scene]);
  return <>
    <instancedMesh ref={cubes} args={[undefined, undefined, CAPACITY]} count={0} frustumCulled={false}>
      <boxGeometry args={[1.6, 1.6, 1.6]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
    <instancedMesh ref={outlines} args={[undefined, undefined, CAPACITY]} count={0} frustumCulled={false}>
      <boxGeometry args={[2, 2, 2]} />
      <meshBasicMaterial wireframe transparent opacity={0.35} toneMapped={false} />
    </instancedMesh>
    <instancedMesh ref={grenadeBodies} args={[undefined, undefined, GRENADE_CAPACITY]} count={0} frustumCulled={false}>
      {/* 세로로 조금 긴 달걀형 몸통 */}
      <sphereGeometry args={[0.8, 14, 10]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
    <instancedMesh ref={grenadeCaps} args={[undefined, undefined, GRENADE_CAPACITY]} count={0} frustumCulled={false}>
      <cylinderGeometry args={[0.32, 0.38, 0.45, 10]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
    <instancedMesh ref={grenadeRings} args={[undefined, undefined, GRENADE_CAPACITY]} count={0} frustumCulled={false}>
      <torusGeometry args={[1.5, 0.07, 6, 28]} />
      <meshBasicMaterial transparent opacity={0.8} toneMapped={false} />
    </instancedMesh>
  </>;
}
