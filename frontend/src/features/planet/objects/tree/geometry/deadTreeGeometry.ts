import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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

export function createDeadTreeGeometry(seed: number) {
  const random = createRandom(seed);
  const trunkPoints = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(1.2, 34, -0.8),
    new THREE.Vector3(-1.5, 67, 1.4),
    new THREE.Vector3(1.1, 98, -1.2),
    new THREE.Vector3(-0.8, 126, 0.5),
  ];
  const trunkRadii = [5.2, 4.2, 3.25, 2.3, 1.05];
  const parts: THREE.BufferGeometry[] = [];

  for (let index = 0; index < trunkPoints.length - 1; index += 1) {
    parts.push(createBranch(
      trunkPoints[index],
      trunkPoints[index + 1],
      trunkRadii[index],
      trunkRadii[index + 1],
    ));
  }

  const primaryCount = 10;
  for (let index = 0; index < primaryCount; index += 1) {
    const progress = index / (primaryCount - 1);
    const height = THREE.MathUtils.lerp(38, 111, progress) + (random() - 0.5) * 4;
    const angle = index * 2.3999632297 + (random() - 0.5) * 0.5;
    const length = THREE.MathUtils.lerp(34, 18, progress) * (0.8 + random() * 0.28);
    const rise = THREE.MathUtils.lerp(13, 18, progress) + (random() - 0.5) * 5;
    const start = new THREE.Vector3(
      Math.sin(height * 0.08) * 1.2,
      height,
      Math.cos(height * 0.07) * 1.1,
    );
    const end = start.clone().add(new THREE.Vector3(
      Math.cos(angle) * length,
      rise,
      Math.sin(angle) * length,
    ));
    const primaryStartRadius = THREE.MathUtils.lerp(2.25, 1.25, progress);
    const fork = start.clone().lerp(end, 0.68);
    parts.push(createBranch(start, fork, primaryStartRadius, primaryStartRadius * 0.5));

    const direction = end.clone().sub(start).normalize();
    const side = new THREE.Vector3().crossVectors(direction, new THREE.Vector3(0, 1, 0)).normalize();
    const mainTip = end.clone().addScaledVector(side, (random() - 0.5) * 4);
    parts.push(createBranch(fork, mainTip, primaryStartRadius * 0.52, 0.24));

    if (random() > 0.2) {
      const forkLength = length * (0.28 + random() * 0.16);
      const forkTip = fork.clone()
        .addScaledVector(direction, forkLength * 0.55)
        .addScaledVector(side, (random() > 0.5 ? 1 : -1) * forkLength)
        .add(new THREE.Vector3(0, forkLength * (0.3 + random() * 0.25), 0));
      parts.push(createBranch(fork, forkTip, primaryStartRadius * 0.42, 0.18));
    }
  }

  const geometry = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!geometry) throw new Error('고사목 지오메트리 병합 실패');
  geometry.computeBoundingSphere();
  return geometry;
}
