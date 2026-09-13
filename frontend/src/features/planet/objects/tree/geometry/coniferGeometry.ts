import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONIFER_NEEDLE_COLORS } from '../config/treePalette';

export interface ConiferGeometry {
  readonly wood: THREE.BufferGeometry;
  readonly leaves: THREE.BufferGeometry;
  readonly leafCount: number;
}

interface DroopingBranch {
  readonly start: THREE.Vector3;
  readonly end: THREE.Vector3;
  readonly progress: number;
}

const BRANCH_COUNT = 38;
const LEAVES_PER_BRANCH = 260;
const TOP_LEAF_COUNT = 320;
const FOLIAGE_LOBE_OFFSETS = [
  [0, 0, 0],
  [-0.14, 0.48, 0.08],
  [0.1, -0.48, -0.06],
  [0.28, 0.2, -0.2],
  [-0.25, -0.18, 0.17],
] as const;

function createRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = Math.imul(state ^ (state >>> 15), 1 | state);
    state ^= state + Math.imul(state ^ (state >>> 7), 61 | state);
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
}

function fract(value: number) {
  return value - Math.floor(value);
}

function createBranchGeometry(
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
    6,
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

function createDroopingBranches(random: () => number): DroopingBranch[] {
  const branches: DroopingBranch[] = [];
  for (let index = 0; index < BRANCH_COUNT; index += 1) {
    const progress = index / (BRANCH_COUNT - 1);
    const height = THREE.MathUtils.lerp(44, 161, progress) + (random() - 0.5) * 3.2;
    const angle = index * 2.3999632297 + (random() - 0.5) * 0.28;
    const envelope = THREE.MathUtils.lerp(40, 8, Math.pow(progress, 0.76));
    const silhouetteWave = 0.9
      + Math.sin(progress * Math.PI * 7 + 0.8) * 0.11
      + (random() - 0.5) * 0.16;
    const length = envelope * silhouetteWave;
    const drop = THREE.MathUtils.lerp(11, 2.5, progress) * (0.88 + random() * 0.2);
    branches.push({
      start: new THREE.Vector3(0, height, 0),
      end: new THREE.Vector3(
        Math.cos(angle) * length,
        height - drop,
        Math.sin(angle) * length,
      ),
      progress,
    });
  }
  return branches;
}

function appendNeedle(
  positions: number[],
  corners: number[],
  flexes: number[],
  normals: number[],
  uvs: number[],
  colors: number[],
  indices: number[],
  center: THREE.Vector3,
  snowExposure: number,
  foliageFlex: number,
  random: () => number,
) {
  const halfWidth = 0.42 + random() * 0.28;
  const halfHeight = 1 + random() * 0.62;
  const angle = random() * Math.PI;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const baseIndex = positions.length / 3;
  const quadCorners = [
    [-halfWidth, -halfHeight],
    [halfWidth, -halfHeight],
    [halfWidth, halfHeight],
    [-halfWidth, halfHeight],
  ] as const;
  const horizontalDirection = new THREE.Vector2(center.x, center.z);
  if (horizontalDirection.lengthSq() < 0.0001) {
    horizontalDirection.set(Math.cos(angle), Math.sin(angle));
  } else {
    horizontalDirection.normalize();
  }
  const upWeight = THREE.MathUtils.lerp(0.04, 0.86, snowExposure);
  const sideWeight = Math.sqrt(1 - upWeight * upWeight);
  const outwardNormal = new THREE.Vector3(
    horizontalDirection.x * sideWeight,
    upWeight,
    horizontalDirection.y * sideWeight,
  );
  const color = new THREE.Color(
    CONIFER_NEEDLE_COLORS[Math.floor(random() * CONIFER_NEEDLE_COLORS.length)],
  );
  color.offsetHSL((random() - 0.5) * 0.015, 0, (random() - 0.5) * 0.025);

  for (const [x, y] of quadCorners) {
    positions.push(center.x, center.y, center.z);
    corners.push(x * cos - y * sin, x * sin + y * cos);
    flexes.push(foliageFlex);
    normals.push(outwardNormal.x, outwardNormal.y, outwardNormal.z);
    colors.push(color.r, color.g, color.b);
  }
  uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
  indices.push(
    baseIndex, baseIndex + 1, baseIndex + 2,
    baseIndex, baseIndex + 2, baseIndex + 3,
  );
}

function appendBranchFoliage(
  branch: DroopingBranch,
  random: () => number,
  positions: number[],
  corners: number[],
  flexes: number[],
  normals: number[],
  uvs: number[],
  colors: number[],
  indices: number[],
) {
  const forward = branch.end.clone().sub(branch.start).normalize();
  const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), forward).normalize();
  const clusterUp = new THREE.Vector3().crossVectors(forward, side).normalize();
  const branchLength = branch.start.distanceTo(branch.end);
  const clusterCenter = branch.start.clone().lerp(branch.end, 0.62);
  const halfLength = branchLength * 0.54;
  const halfWidth = THREE.MathUtils.lerp(14.2, 6.2, branch.progress);
  const halfThickness = THREE.MathUtils.lerp(8.4, 3.8, branch.progress);

  for (let index = 0; index < LEAVES_PER_BRANCH; index += 1) {
    const lobeIndex = index % FOLIAGE_LOBE_OFFSETS.length;
    const localIndex = Math.floor(index / FOLIAGE_LOBE_OFFSETS.length);
    const lobeOffset = FOLIAGE_LOBE_OFFSETS[lobeIndex];
    const longitudinal = (
      (fract((localIndex + 0.5) * 0.75487766625) * 2 - 1) * halfLength * 0.68
      + lobeOffset[0] * halfLength
    );
    const crossAngle = localIndex * 2.3999632297 + lobeIndex * 0.9 + random() * 0.15;
    const crossRadius = Math.sqrt(random());
    const localLongitudinal = longitudinal - lobeOffset[0] * halfLength;
    const taper = Math.sqrt(Math.max(
      0.12,
      1 - (localLongitudinal / (halfLength * 0.72)) ** 2,
    ));
    const verticalLayer = Math.sin(crossAngle) * crossRadius * 0.64 + lobeOffset[2];
    const center = clusterCenter.clone()
      .addScaledVector(forward, longitudinal)
      .addScaledVector(
        side,
        (Math.cos(crossAngle) * crossRadius * 0.64 + lobeOffset[1]) * halfWidth * taper,
      )
      .addScaledVector(
        clusterUp,
        verticalLayer * halfThickness * taper,
      );
    const snowExposure = THREE.MathUtils.smoothstep(verticalLayer, -0.2, 0.7);
    const branchDistance = center.clone().sub(branch.start).dot(forward) / branchLength;
    const foliageFlex = THREE.MathUtils.smoothstep(branchDistance, 0.08, 0.94) * 0.72;
    appendNeedle(
      positions,
      corners,
      flexes,
      normals,
      uvs,
      colors,
      indices,
      center,
      snowExposure,
      foliageFlex,
      random,
    );
  }
}

export function createConiferGeometry(seed: number): ConiferGeometry {
  const random = createRandom(seed);
  const branches = createDroopingBranches(random);
  const woodParts = [
    createBranchGeometry(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.4, 62, -0.3), 3.5, 2.7),
    createBranchGeometry(new THREE.Vector3(0.4, 62, -0.3), new THREE.Vector3(-0.5, 121, 0.5), 2.7, 1.65),
    createBranchGeometry(new THREE.Vector3(-0.5, 121, 0.5), new THREE.Vector3(0, 174, 0), 1.65, 0.35),
    ...branches.map((branch) => createBranchGeometry(
      branch.start,
      branch.end,
      THREE.MathUtils.lerp(1.4, 0.5, branch.progress),
      0.2,
    )),
  ];
  const wood = mergeGeometries(woodParts, false);
  woodParts.forEach((part) => part.dispose());
  if (!wood) throw new Error('침엽수 줄기 지오메트리 병합 실패');

  const positions: number[] = [];
  const corners: number[] = [];
  const flexes: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  branches.forEach((branch) => appendBranchFoliage(
    branch,
    random,
    positions,
    corners,
    flexes,
    normals,
    uvs,
    colors,
    indices,
  ));

  for (let index = 0; index < TOP_LEAF_COUNT; index += 1) {
    const progress = fract((index + 0.5) * 0.75487766625);
    const height = THREE.MathUtils.lerp(151, 176, progress);
    const radius = (1 - progress) * 8 * Math.sqrt(random());
    const angle = index * 2.3999632297;
    appendNeedle(
      positions,
      corners,
      flexes,
      normals,
      uvs,
      colors,
      indices,
      new THREE.Vector3(Math.cos(angle) * radius, height, Math.sin(angle) * radius),
      THREE.MathUtils.clamp(0.42 + progress * 0.5 + (random() - 0.5) * 0.18, 0, 1),
      THREE.MathUtils.lerp(0.28, 0.72, progress),
      random,
    );
  }

  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  leaves.setAttribute('leafCorner', new THREE.Float32BufferAttribute(corners, 2));
  leaves.setAttribute('foliageFlex', new THREE.Float32BufferAttribute(flexes, 1));
  leaves.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  leaves.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  leaves.setIndex(indices);
  leaves.computeBoundingSphere();

  return {
    wood,
    leaves,
    leafCount: BRANCH_COUNT * LEAVES_PER_BRANCH + TOP_LEAF_COUNT,
  };
}
