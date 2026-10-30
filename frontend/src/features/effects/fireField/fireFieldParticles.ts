import * as THREE from 'three';
import type { TerrainSurfaceIndex } from '@/features/planet/terrainSurfaceIndex';
import type { FireFieldFx } from './useFireFieldFxStore';

export const FIRE_FIELD_SEGMENTS = 64;
export const FIRE_FIELD_RINGS = 10;
export const FIRE_FIELD_WISPS = 16;
export const FIRE_FIELD_EMBERS = 8;
export const FIRE_FIELD_VERTICES = (FIRE_FIELD_RINGS + 1) * (FIRE_FIELD_SEGMENTS + 1);
export const FIRE_FIELD_INDICES = FIRE_FIELD_RINGS * FIRE_FIELD_SEGMENTS * 6;
const UP = new THREE.Vector3(0, 1, 0);
export const FIRE_FIELD_PARTICLES = Array.from({ length: FIRE_FIELD_VERTICES }, (_, i) => {
  const radius = Math.floor(i / (FIRE_FIELD_SEGMENTS + 1)) / FIRE_FIELD_RINGS;
  const angle = (i % (FIRE_FIELD_SEGMENTS + 1)) / FIRE_FIELD_SEGMENTS * Math.PI * 2;
  return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
});

/** Sample only on creation; every disk vertex follows the actual terrain. */
export function createFireFieldLayout(field: FireFieldFx, terrain?: TerrainSurfaceIndex) {
  const origin = new THREE.Vector3(field.origin.x, field.origin.y, field.origin.z);
  const up = origin.lengthSq() > .01 ? origin.clone().normalize() : UP.clone();
  const rotation = new THREE.Quaternion().setFromUnitVectors(UP, up);
  const point = new THREE.Vector3();
  return FIRE_FIELD_PARTICLES.map(p => {
    point.set(p.x * field.radius, 0, p.z * field.radius).applyQuaternion(rotation).add(origin);
    const hit = terrain?.sample(point.x, point.y, point.z, point.length() + field.radius + 40);
    const position = hit ? new THREE.Vector3(...hit.position) : point.clone();
    const normal = hit ? new THREE.Vector3(...hit.normal).normalize() : up.clone();
    if (normal.dot(up) < 0) normal.negate();
    const visible = !terrain || (!!hit && position.distanceTo(origin) <= field.radius + .15);
    position.addScaledVector(normal, .045);
    return { position, normal, visible };
  });
}

/** One pooled draw for all fields, with a continuous UV space per disk. */
export function createFireFieldGeometry(capacity: number) {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(capacity * FIRE_FIELD_VERTICES * 3);
  const uvs = new Float32Array(capacity * FIRE_FIELD_VERTICES * 2);
  const indices = new Uint32Array(capacity * FIRE_FIELD_INDICES);
  let cursor = 0;
  for (let slot = 0; slot < capacity; slot++) {
    const offset = slot * FIRE_FIELD_VERTICES;
    for (let i = 0; i < FIRE_FIELD_VERTICES; i++) {
      const p = FIRE_FIELD_PARTICLES[i];
      uvs[(offset + i) * 2] = p.x * .5 + .5;
      uvs[(offset + i) * 2 + 1] = p.z * .5 + .5;
    }
    for (let ring = 0; ring < FIRE_FIELD_RINGS; ring++) {
      for (let segment = 0; segment < FIRE_FIELD_SEGMENTS; segment++) {
        const a = offset + ring * (FIRE_FIELD_SEGMENTS + 1) + segment;
        const b = a + FIRE_FIELD_SEGMENTS + 1;
        indices.set([a, b, a + 1, a + 1, b, b + 1], cursor); cursor += 6;
      }
    }
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('fireLife', new THREE.BufferAttribute(new Float32Array(positions.length), 3));
  geometry.setAttribute('fireVisible', new THREE.BufferAttribute(new Float32Array(capacity * FIRE_FIELD_VERTICES), 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.setDrawRange(0, 0);
  return geometry;
}
