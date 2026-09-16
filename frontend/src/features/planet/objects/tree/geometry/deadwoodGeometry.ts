import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { DeadwoodKind } from '../config/deadwoodPresets';

function createRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = Math.imul(state ^ (state >>> 15), 1 | state);
    state ^= state + Math.imul(state ^ (state >>> 7), 61 | state);
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
}

function createBranch(
  start: THREE.Vector3,
  end: THREE.Vector3,
  startRadius: number,
  endRadius: number,
) {
  const direction = end.clone().sub(start);
  const geometry = new THREE.CylinderGeometry(
    endRadius,
    startRadius,
    direction.length(),
    5,
    1,
    false,
  );
  geometry.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.normalize(),
    ),
  );
  geometry.translate(
    (start.x + end.x) * 0.5,
    (start.y + end.y) * 0.5,
    (start.z + end.z) * 0.5,
  );
  return geometry;
}

function createJaggedTrunk(
  random: () => number,
  height: number,
  bottomRadius: number,
  topRadius: number,
) {
  const sides = 6;
  const positions: number[] = [];
  const indices: number[] = [];
  const topHeights: number[] = [];

  for (let index = 0; index < sides; index += 1) {
    const angle = index / sides * Math.PI * 2;
    positions.push(Math.cos(angle) * bottomRadius, 0, Math.sin(angle) * bottomRadius);
  }
  for (let index = 0; index < sides; index += 1) {
    const angle = index / sides * Math.PI * 2;
    const topHeight = height + (random() - 0.5) * height * 0.18;
    topHeights.push(topHeight);
    positions.push(Math.cos(angle) * topRadius, topHeight, Math.sin(angle) * topRadius);
  }

  const bottomCenter = positions.length / 3;
  positions.push(0, 0, 0);
  const topCenter = positions.length / 3;
  positions.push(0, topHeights.reduce((sum, value) => sum + value, 0) / sides, 0);

  for (let index = 0; index < sides; index += 1) {
    const next = (index + 1) % sides;
    indices.push(index, sides + next, next, index, sides + index, sides + next);
    indices.push(bottomCenter, index, next);
    indices.push(topCenter, sides + next, sides + index);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createStumpGeometry(random: () => number) {
  const parts: THREE.BufferGeometry[] = [createJaggedTrunk(random, 23, 7.2, 5.4)];
  const rootCount = 7;
  for (let index = 0; index < rootCount; index += 1) {
    const angle = index / rootCount * Math.PI * 2 + (random() - 0.5) * 0.25;
    const length = 10 + random() * 5;
    parts.push(createBranch(
      new THREE.Vector3(Math.cos(angle) * 3.5, 3.2, Math.sin(angle) * 3.5),
      new THREE.Vector3(Math.cos(angle) * length, 0.7, Math.sin(angle) * length),
      2.4,
      0.35,
    ));
  }
  const geometry = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!geometry) throw new Error('그루터기 지오메트리 병합 실패');
  return geometry;
}

function createBrokenTreeGeometry(random: () => number) {
  const parts: THREE.BufferGeometry[] = [createJaggedTrunk(random, 78, 5.4, 2.7)];
  const stubHeights = [29, 47, 63];
  stubHeights.forEach((height, index) => {
    const angle = index * 2.35 + random() * 0.45;
    const length = 13 + random() * 8;
    const start = new THREE.Vector3(0, height, 0);
    const end = new THREE.Vector3(
      Math.cos(angle) * length,
      height + 5 + random() * 6,
      Math.sin(angle) * length,
    );
    parts.push(createBranch(start, end, 1.65 - index * 0.22, 0.28));
  });
  const geometry = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!geometry) throw new Error('부러진 나무 지오메트리 병합 실패');
  return geometry;
}

export function createDeadwoodGeometry(kind: DeadwoodKind, seed: number) {
  const random = createRandom(seed);
  const geometry = kind === 'stump'
    ? createStumpGeometry(random)
    : createBrokenTreeGeometry(random);
  geometry.computeBoundingSphere();
  return geometry;
}
