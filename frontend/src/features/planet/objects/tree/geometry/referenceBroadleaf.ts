import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BROADLEAF_CANOPY_PALETTES } from '../config/treePalette';

export interface ReferenceBroadleafGeometry {
  readonly wood: THREE.BufferGeometry;
  readonly leaves: THREE.BufferGeometry;
  readonly leafCount: number;
}

export interface ReferenceBroadleafOptions {
  readonly seed: number;
  readonly architecture: BroadleafArchitecture;
  readonly heightScale: number;
  readonly canopyHorizontalScale: number;
  readonly canopyVerticalScale: number;
  readonly leafDensity: number;
  readonly trunkRadiusScale: number;
  readonly canopyPalettes?: readonly (readonly [string, string, string])[];
}

export type BroadleafArchitecture = 'spiral' | 'tiered' | 'columnar' | 'alternate';

interface CanopyCluster {
  readonly center: readonly [number, number, number];
  readonly radius: readonly [number, number, number];
  readonly colors: readonly [string, string, string];
  readonly attachHeight: number;
}

interface CanopyBlueprint {
  readonly height: number;
  readonly distance: number;
  readonly azimuth: number;
  readonly horizontalRadius: number;
  readonly verticalRadius: number;
  readonly attachHeight: number;
  readonly palette: number;
}

const CANOPY_ARCHITECTURES: Record<BroadleafArchitecture, readonly CanopyBlueprint[]> = {
  spiral: [
    { height: 73, distance: 34, azimuth: 0.2, horizontalRadius: 27, verticalRadius: 17, attachHeight: 48, palette: 0 },
    { height: 79, distance: 33, azimuth: 2.75, horizontalRadius: 27, verticalRadius: 17, attachHeight: 55, palette: 1 },
    { height: 98, distance: 35, azimuth: 1.5, horizontalRadius: 29, verticalRadius: 18, attachHeight: 72, palette: 2 },
    { height: 105, distance: 34, azimuth: 3.95, horizontalRadius: 29, verticalRadius: 19, attachHeight: 80, palette: 3 },
    { height: 120, distance: 34, azimuth: 5.85, horizontalRadius: 29, verticalRadius: 19, attachHeight: 95, palette: 4 },
    { height: 130, distance: 32, azimuth: 2.05, horizontalRadius: 29, verticalRadius: 19, attachHeight: 104, palette: 5 },
    { height: 139, distance: 28, azimuth: 4.35, horizontalRadius: 28, verticalRadius: 19, attachHeight: 116, palette: 6 },
    { height: 151, distance: 20, azimuth: 0.7, horizontalRadius: 28, verticalRadius: 20, attachHeight: 128, palette: 4 },
    { height: 161, distance: 5, azimuth: 3.2, horizontalRadius: 30, verticalRadius: 21, attachHeight: 139, palette: 7 },
  ],
  tiered: [
    { height: 72, distance: 39, azimuth: 0.1, horizontalRadius: 27, verticalRadius: 16, attachHeight: 47, palette: 0 },
    { height: 75, distance: 38, azimuth: 3.25, horizontalRadius: 27, verticalRadius: 16, attachHeight: 50, palette: 1 },
    { height: 96, distance: 41, azimuth: 1.25, horizontalRadius: 29, verticalRadius: 17, attachHeight: 69, palette: 2 },
    { height: 99, distance: 40, azimuth: 4.4, horizontalRadius: 29, verticalRadius: 17, attachHeight: 72, palette: 3 },
    { height: 120, distance: 36, azimuth: 2.35, horizontalRadius: 29, verticalRadius: 18, attachHeight: 94, palette: 4 },
    { height: 123, distance: 35, azimuth: 5.5, horizontalRadius: 29, verticalRadius: 18, attachHeight: 97, palette: 5 },
    { height: 143, distance: 26, azimuth: 0.45, horizontalRadius: 28, verticalRadius: 19, attachHeight: 118, palette: 6 },
    { height: 147, distance: 25, azimuth: 3.6, horizontalRadius: 28, verticalRadius: 19, attachHeight: 122, palette: 4 },
    { height: 160, distance: 4, azimuth: 1.8, horizontalRadius: 30, verticalRadius: 20, attachHeight: 137, palette: 7 },
  ],
  columnar: [
    { height: 68, distance: 25, azimuth: 0.15, horizontalRadius: 24, verticalRadius: 18, attachHeight: 47, palette: 0 },
    { height: 82, distance: 25, azimuth: 2.45, horizontalRadius: 24, verticalRadius: 18, attachHeight: 59, palette: 1 },
    { height: 96, distance: 26, azimuth: 4.75, horizontalRadius: 25, verticalRadius: 19, attachHeight: 72, palette: 2 },
    { height: 110, distance: 25, azimuth: 0.8, horizontalRadius: 25, verticalRadius: 19, attachHeight: 85, palette: 3 },
    { height: 124, distance: 24, azimuth: 3.1, horizontalRadius: 25, verticalRadius: 19, attachHeight: 99, palette: 4 },
    { height: 138, distance: 22, azimuth: 5.4, horizontalRadius: 25, verticalRadius: 20, attachHeight: 113, palette: 5 },
    { height: 151, distance: 17, azimuth: 1.45, horizontalRadius: 26, verticalRadius: 20, attachHeight: 127, palette: 6 },
    { height: 163, distance: 4, azimuth: 3.75, horizontalRadius: 28, verticalRadius: 21, attachHeight: 140, palette: 7 },
  ],
  alternate: [
    { height: 70, distance: 29, azimuth: 0.4, horizontalRadius: 25, verticalRadius: 17, attachHeight: 48, palette: 0 },
    { height: 88, distance: 28, azimuth: 2.85, horizontalRadius: 26, verticalRadius: 18, attachHeight: 65, palette: 2 },
    { height: 106, distance: 29, azimuth: 5.2, horizontalRadius: 26, verticalRadius: 18, attachHeight: 82, palette: 3 },
    { height: 124, distance: 25, azimuth: 1.25, horizontalRadius: 26, verticalRadius: 19, attachHeight: 100, palette: 4 },
    { height: 141, distance: 20, azimuth: 3.7, horizontalRadius: 27, verticalRadius: 20, attachHeight: 117, palette: 6 },
    { height: 157, distance: 4, azimuth: 6, horizontalRadius: 29, verticalRadius: 21, attachHeight: 135, palette: 7 },
  ],
};

const LEAVES_PER_CLUSTER = 920;
const SUBCLUSTER_OFFSETS = [
  [0, 0.03, 0],
  [-0.24, 0.12, 0.12],
  [0.23, 0.09, -0.14],
  [-0.08, -0.18, 0.18],
  [0.12, -0.15, -0.19],
] as const;

function createRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = Math.imul(state ^ (state >>> 15), 1 | state);
    state ^= state + Math.imul(state ^ (state >>> 7), 61 | state);
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanopyClusters(
  random: () => number,
  options: ReferenceBroadleafOptions,
): CanopyCluster[] {
  return CANOPY_ARCHITECTURES[options.architecture].map((blueprint) => {
    const azimuth = blueprint.azimuth + (random() - 0.5) * 0.3;
    const distance = blueprint.distance
      * options.canopyHorizontalScale
      * (0.92 + random() * 0.16);
    const horizontalRadius = blueprint.horizontalRadius
      * options.canopyHorizontalScale
      * (0.94 + random() * 0.12);
    return {
      center: [
        Math.cos(azimuth) * distance,
        (blueprint.height + (random() - 0.5) * 3) * options.heightScale,
        Math.sin(azimuth) * distance,
      ],
      radius: [
        horizontalRadius,
        blueprint.verticalRadius
          * options.canopyVerticalScale
          * (0.94 + random() * 0.12),
        horizontalRadius * (0.94 + random() * 0.12),
      ],
      colors: (options.canopyPalettes ?? BROADLEAF_CANOPY_PALETTES)[blueprint.palette
        % (options.canopyPalettes ?? BROADLEAF_CANOPY_PALETTES).length],
      attachHeight: (
        blueprint.attachHeight + (random() - 0.5) * 2
      ) * options.heightScale,
    };
  });
}

function createWoodGeometry(
  random: () => number,
  clusters: readonly CanopyCluster[],
  options: ReferenceBroadleafOptions,
) {
  const heightScale = options.heightScale;
  const radiusScale = options.trunkRadiusScale;
  const trunkPoints = [
    [0, 0, 0],
    [(random() - 0.5) * 1.2, 56 * heightScale, (random() - 0.5) * 1.2],
    [(random() - 0.5) * 2, 108 * heightScale, (random() - 0.5) * 2],
    [(random() - 0.5) * 2.5, 154 * heightScale, (random() - 0.5) * 2.5],
  ] as const;
  const parts = [
    createBranch(trunkPoints[0], trunkPoints[1], 3.4 * radiusScale, 2.7 * radiusScale),
    createBranch(trunkPoints[1], trunkPoints[2], 2.7 * radiusScale, 1.8 * radiusScale),
    createBranch(trunkPoints[2], trunkPoints[3], 1.8 * radiusScale, 0.8 * radiusScale),
  ];

  for (const cluster of clusters) {
    const start = new THREE.Vector3(0, cluster.attachHeight, 0);
    const center = new THREE.Vector3(...cluster.center);
    const innerEnd = center.clone().lerp(start, 0.18);
    const heightProgress = cluster.attachHeight / 160;
    parts.push(createBranch(
      start.toArray(),
      innerEnd.toArray(),
      THREE.MathUtils.lerp(2.1, 1.05, heightProgress) * radiusScale,
      THREE.MathUtils.lerp(0.65, 0.38, heightProgress) * radiusScale,
    ));
  }

  const wood = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!wood) throw new Error('나무 줄기 지오메트리 병합 실패');
  return wood;
}

function createBranch(
  startTuple: readonly number[],
  endTuple: readonly number[],
  startRadius: number,
  endRadius: number,
) {
  const start = new THREE.Vector3().fromArray(startTuple);
  const end = new THREE.Vector3().fromArray(endTuple);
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

function fract(value: number) {
  return value - Math.floor(value);
}

function createVolumetricClusterPoint(
  random: () => number,
  cluster: CanopyCluster,
  leafIndex: number,
) {
  const subclusterIndex = leafIndex % SUBCLUSTER_OFFSETS.length;
  const localIndex = Math.floor(leafIndex / SUBCLUSTER_OFFSETS.length);
  const offset = SUBCLUSTER_OFFSETS[subclusterIndex];
  const phase = cluster.center[0] * 0.013
    + cluster.center[1] * 0.007
    + subclusterIndex * 0.173;
  const longitude = fract((localIndex + 0.5) * 0.61803398875 + phase) * Math.PI * 2;
  const vertical = fract((localIndex + 0.5) * 0.75487766625 + phase * 0.7) * 2 - 1;
  const planarRadius = Math.sqrt(Math.max(0, 1 - vertical * vertical));
  const radial = Math.cbrt(
    0.08 + fract((localIndex + 0.5) * 0.56984029099 + phase * 1.3) * 0.92,
  );
  const irregularity = 0.92
    + Math.sin(longitude * 3 + vertical * 2.7 + subclusterIndex) * 0.045
    + Math.sin(longitude * 5 - vertical * 3.1) * 0.025;
  const jitter = () => (random() - 0.5) * 0.7;
  const subclusterScale = 0.7;
  const x = (
    offset[0] + Math.cos(longitude) * planarRadius * radial * subclusterScale
  ) * cluster.radius[0] * irregularity + jitter();
  const y = (
    offset[1] + vertical * radial * subclusterScale
  ) * cluster.radius[1] * irregularity + jitter();
  const z = (
    offset[2] + Math.sin(longitude) * planarRadius * radial * subclusterScale
  ) * cluster.radius[2] * irregularity + jitter();
  return new THREE.Vector3(
    cluster.center[0] + x,
    cluster.center[1] + y,
    cluster.center[2] + z,
  );
}

function appendBillboardLeaf(
  positions: number[],
  corners: number[],
  flexes: number[],
  normals: number[],
  uvs: number[],
  colors: number[],
  indices: number[],
  center: THREE.Vector3,
  cluster: CanopyCluster,
  random: () => number,
) {
  const baseSize = 1.1 + random() * 0.4;
  const shapeRoll = random();
  const aspect = shapeRoll < 0.4
    ? 0.94 + random() * 0.12
    : shapeRoll < 0.72
      ? 0.62 + random() * 0.17
      : 1.16 + random() * 0.28;
  const halfWidth = baseSize;
  const halfHeight = baseSize * aspect;
  const angle = random() * Math.PI;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const baseIndex = positions.length / 3;
  const relativeX = (center.x - cluster.center[0]) / cluster.radius[0];
  const relativeY = (center.y - cluster.center[1]) / cluster.radius[1];
  const relativeZ = (center.z - cluster.center[2]) / cluster.radius[2];
  const clusterDistance = Math.sqrt(
    relativeX * relativeX + relativeY * relativeY + relativeZ * relativeZ,
  );
  const foliageFlex = THREE.MathUtils.smoothstep(clusterDistance, 0.08, 0.92);
  const quadCorners = [
    [-halfWidth, -halfHeight],
    [halfWidth, -halfHeight],
    [halfWidth, halfHeight],
    [-halfWidth, halfHeight],
  ] as const;
  const outwardNormal = center.clone()
    .sub(new THREE.Vector3(...cluster.center))
    .normalize();
  if (outwardNormal.lengthSq() < 0.1) outwardNormal.set(0, 1, 0);
  const color = new THREE.Color(cluster.colors[Math.floor(random() * cluster.colors.length)]);
  color.offsetHSL(
    (random() - 0.5) * 0.018,
    (random() - 0.5) * 0.045,
    (random() - 0.5) * 0.025,
  );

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

export function createReferenceBroadleafGeometry(
  options: ReferenceBroadleafOptions,
): ReferenceBroadleafGeometry {
  const skeletonRandom = createRandom(options.seed ^ 0xa341316c);
  const leafRandom = createRandom(options.seed ^ 0xc8013ea4);
  const clusters = createCanopyClusters(skeletonRandom, options);
  const wood = createWoodGeometry(skeletonRandom, clusters, options);
  const leavesPerCluster = Math.round(LEAVES_PER_CLUSTER * options.leafDensity);

  const positions: number[] = [];
  const corners: number[] = [];
  const flexes: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (const cluster of clusters) {
    for (let index = 0; index < leavesPerCluster; index += 1) {
      appendBillboardLeaf(
        positions,
        corners,
        flexes,
        normals,
        uvs,
        colors,
        indices,
        createVolumetricClusterPoint(leafRandom, cluster, index),
        cluster,
        leafRandom,
      );
    }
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
    leafCount: clusters.length * leavesPerCluster,
  };
}
