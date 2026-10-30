import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getSharedTerrainSurfaceIndex } from '@/features/planet/terrainSurfaceIndex';
import { FIRE_FIELD_LIMIT, useFireFieldFxStore } from './useFireFieldFxStore';
import { createFireFieldGeometry, createFireFieldLayout, FIRE_FIELD_EMBERS, FIRE_FIELD_INDICES,
  FIRE_FIELD_RINGS, FIRE_FIELD_SEGMENTS, FIRE_FIELD_VERTICES, FIRE_FIELD_WISPS } from './fireFieldParticles';
import { createFireFieldMaterials } from '@/features/graphic/shader/tsl/fireFieldShader';

type Layout = ReturnType<typeof createFireFieldLayout>;
interface FieldSlot { slot: number; layout: Layout; startedAt: number; durationMs: number }

/** A continuous animated fire surface, soft rim wisps, and a few floating embers. */
export function FireFieldFxRenderer({ terrain }: { terrain?: readonly THREE.BufferGeometry[] }) {
  const wisps = useRef<THREE.InstancedMesh>(null), embers = useRef<THREE.InstancedMesh>(null);
  const surface = useMemo(() => terrain?.length ? getSharedTerrainSurfaceIndex(terrain) : undefined, [terrain]);
  const resources = useMemo(() => ({ geometry: createFireFieldGeometry(FIRE_FIELD_LIMIT), ...createFireFieldMaterials() }), []);
  const runtime = useRef(resources);
  const cache = useRef(new Map<string, FieldSlot>());
  const occupied = useRef(new Uint8Array(FIRE_FIELD_LIMIT));
  const scratch = useRef({ dummy: new THREE.Object3D(), color: new THREE.Color(),
    right: new THREE.Vector3(), facing: new THREE.Vector3(), basis: new THREE.Matrix4() });

  useLayoutEffect(() => {
    for (const mesh of [wisps.current, embers.current]) {
      if (!mesh) continue;
      for (let i = 0; i < mesh.instanceMatrix.count; i++) mesh.setColorAt(i, scratch.current.color.setRGB(0, 0, 0));
    }
    const layouts = cache.current;
    return () => {
      resources.geometry.dispose(); resources.material.dispose(); resources.wisp.dispose(); layouts.clear();
    };
  }, [resources]);

  useFrame(({ camera }) => {
    if (!wisps.current || !embers.current) return;
    const now = performance.now(), data = runtime.current;
    data.clock.value = now / 1000;
    useFireFieldFxStore.getState().drainExpired(now);
    const fields = useFireFieldFxStore.getState().fields;
    const geometry = data.geometry;
    const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
    const life = geometry.getAttribute('fireLife') as THREE.BufferAttribute;
    const visible = geometry.getAttribute('fireVisible') as THREE.BufferAttribute;
    let changed = false, lifeChanged = false, maxSlot = -1;
    for (const [id, cached] of cache.current) {
      if (fields.some(field => field.id === id)) continue;
      cache.current.delete(id); occupied.current[cached.slot] = 0;
      (visible.array as Float32Array).fill(0, cached.slot * FIRE_FIELD_VERTICES, (cached.slot + 1) * FIRE_FIELD_VERTICES);
      changed = true;
    }
    const { dummy, color, right, facing, basis } = scratch.current;
    let wispCount = 0, emberCount = 0;
    for (const field of fields) {
      let cached = cache.current.get(field.id);
      if (!cached) {
        const slot = occupied.current.indexOf(0);
        if (slot < 0) continue;
        occupied.current[slot] = 1;
        cached = { slot, layout: createFireFieldLayout(field, surface), startedAt: -1, durationMs: 0 };
        cache.current.set(field.id, cached);
        for (let i = 0; i < FIRE_FIELD_VERTICES; i++) {
          const sample = cached.layout[i], vertex = slot * FIRE_FIELD_VERTICES + i;
          positions.setXYZ(vertex, sample.position.x, sample.position.y, sample.position.z);
          visible.setX(vertex, sample.visible ? 1 : 0);
        }
        changed = true;
      }
      maxSlot = Math.max(maxSlot, cached.slot);
      if (cached.startedAt !== field.startedAt || cached.durationMs !== field.durationMs) {
        let seed = 0;
        for (let i = 0; i < field.id.length; i++) seed = (seed * 31 + field.id.charCodeAt(i)) | 0;
        for (let i = 0; i < FIRE_FIELD_VERTICES; i++) {
          life.setXYZ(cached.slot * FIRE_FIELD_VERTICES + i, field.startedAt / 1000, field.durationMs / 1000, (seed >>> 0) % 1000 / 100);
        }
        cached.startedAt = field.startedAt; cached.durationMs = field.durationMs; lifeChanged = true;
      }
      const elapsed = Math.max(0, now - field.startedAt), seconds = elapsed / 1000;
      const fade = Math.min(1, elapsed / 200, Math.max(0, (field.durationMs - elapsed) / 500));
      const size = Math.max(.6, Math.min(1.5, Math.sqrt(field.radius / 4.2)));
      for (let i = 0; i < FIRE_FIELD_WISPS; i++) {
        const sample = cached.layout[(FIRE_FIELD_RINGS - 1) * (FIRE_FIELD_SEGMENTS + 1) + i * 4];
        if (!sample.visible) continue;
        const phase = (seconds * (.8 + i % 3 * .1) + i * .173) % 1;
        const envelope = Math.sin(phase * Math.PI) * fade;
        dummy.position.copy(sample.position).addScaledVector(sample.normal, .12 * size * envelope);
        facing.copy(camera.position).sub(dummy.position);
        right.crossVectors(sample.normal, facing).normalize();
        if (right.lengthSq() < .001) right.set(1, 0, 0);
        facing.crossVectors(right, sample.normal).normalize();
        basis.makeBasis(right, sample.normal, facing); dummy.quaternion.setFromRotationMatrix(basis);
        dummy.scale.set(.5 * size * envelope, (.32 + i % 4 * .08) * size * envelope, 1);
        dummy.updateMatrix(); wisps.current.setMatrixAt(wispCount, dummy.matrix);
        wisps.current.setColorAt(wispCount++, color.setRGB(1, .85, .7).multiplyScalar(envelope));
      }
      for (let i = 0; i < FIRE_FIELD_EMBERS; i++) {
        const sample = cached.layout[5 * (FIRE_FIELD_SEGMENTS + 1) + i * 8];
        if (!sample.visible) continue;
        const phase = (seconds * (.42 + i % 3 * .07) + i * .137) % 1;
        dummy.position.copy(sample.position).addScaledVector(sample.normal, .1 + phase * 1.1 * size);
        dummy.quaternion.identity();
        dummy.scale.setScalar(.022 * Math.sin(phase * Math.PI) * fade * size);
        dummy.updateMatrix(); embers.current.setMatrixAt(emberCount, dummy.matrix);
        embers.current.setColorAt(emberCount++, color.setRGB(2.3, .5, .035).multiplyScalar(fade));
      }
    }
    geometry.setDrawRange(0, (maxSlot + 1) * FIRE_FIELD_INDICES);
    if (changed) { positions.needsUpdate = true; visible.needsUpdate = true; }
    if (lifeChanged) life.needsUpdate = true;
    for (const [mesh, count] of [[wisps.current, wispCount], [embers.current, emberCount]] as const) {
      const wasVisible = mesh.count > 0; mesh.count = count;
      if (count || wasVisible) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true; }
    }
  });
  return <>
    <mesh name="fire-field-surface" geometry={resources.geometry} material={resources.material} frustumCulled={false} renderOrder={2} />
    <instancedMesh name="fire-field-wisps" ref={wisps} args={[undefined, resources.wisp, FIRE_FIELD_LIMIT * FIRE_FIELD_WISPS]} count={0} frustumCulled={false} renderOrder={3}>
      <planeGeometry />
    </instancedMesh>
    <instancedMesh name="fire-field-embers" ref={embers} args={[undefined, undefined, FIRE_FIELD_LIMIT * FIRE_FIELD_EMBERS]} count={0} frustumCulled={false}>
      <sphereGeometry args={[1, 6, 4]} /><meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  </>;
}
