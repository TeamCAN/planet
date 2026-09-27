import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUSH_FOLIAGE_PALETTES } from '../config/bushPalette';

export type BushArchitecture = 'rounded' | 'spreading' | 'upright';

export interface ProceduralBushOptions {
  readonly seed: number;
  readonly architecture: BushArchitecture;
  readonly width: number;
  readonly height: number;
  readonly branchCount: number;
  readonly leafDensity: number;
  readonly palette: number;
  readonly paletteColors?: readonly string[];
}

export interface ProceduralBushGeometry {
  readonly wood: THREE.BufferGeometry;
  readonly leaves: THREE.BufferGeometry;
  readonly leafCount: number;
}

interface FoliageCluster {
  readonly center: THREE.Vector3;
  readonly radius: THREE.Vector3;
}

const GOLDEN_ANGLE = 2.3999632297;
const LEAVES_PER_CLUSTER = 120;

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

function getArchitectureShape(architecture: BushArchitecture) {
  if (architecture === 'spreading') {
    return { radialScale: 1.05, heightScale: 0.72, clusterHeight: 0.23 };
  }
  if (architecture === 'upright') {
    return { radialScale: 0.72, heightScale: 1.08, clusterHeight: 0.34 };
  }
  return { radialScale: 0.86, heightScale: 0.9, clusterHeight: 0.29 };
}

function createStructure(random: () => number, options: ProceduralBushOptions) {
  const shape = getArchitectureShape(options.architecture);
  const woodParts: THREE.BufferGeometry[] = [];
  const clusters: FoliageCluster[] = [];
  const halfWidth = options.width * 0.5;

  for (let index = 0; index < options.branchCount; index += 1) {
    const sectorOffset = options.architecture === 'spreading'
      ? (index % 4) * Math.PI * 0.5
      : index * GOLDEN_ANGLE;
    const angle = sectorOffset + (random() - 0.5) * 0.55;
    const radialLength = halfWidth
      * shape.radialScale
      * (0.62 + random() * 0.34);
    const heightProgress = options.architecture === 'upright'
      ? 0.7 + random() * 0.28
      : 0.58 + random() * 0.32;
    const end = new THREE.Vector3(
      Math.cos(angle) * radialLength,
      options.height * shape.heightScale * heightProgress,
      Math.sin(angle) * radialLength,
    );
    const bendAngle = angle + (random() - 0.5) * 0.7;
    const middle = new THREE.Vector3(
      Math.cos(bendAngle) * radialLength * 0.46,
      end.y * (0.42 + random() * 0.12),
      Math.sin(bendAngle) * radialLength * 0.46,
    );
    const start = new THREE.Vector3(
      (random() - 0.5) * 2.4,
      0,
      (random() - 0.5) * 2.4,
    );
    woodParts.push(
      createBranch(start, middle, 0.75 + random() * 0.25, 0.46),
      createBranch(middle, end, 0.46, 0.16),
    );

    const sideAngle = angle + (index % 2 === 0 ? 0.72 : -0.72);
    const sideEnd = middle.clone().add(new THREE.Vector3(
      Math.cos(sideAngle) * radialLength * 0.32,
      options.height * (0.12 + random() * 0.1),
      Math.sin(sideAngle) * radialLength * 0.32,
    ));
    woodParts.push(createBranch(middle, sideEnd, 0.32, 0.12));

    const horizontalRadius = options.width * (0.2 + random() * 0.035);
    const verticalRadius = options.height * shape.clusterHeight * (0.9 + random() * 0.16);
    clusters.push({
      center: end,
      radius: new THREE.Vector3(horizontalRadius, verticalRadius, horizontalRadius * 0.9),
    });
    if (index % 2 === 0) {
      clusters.push({
        center: sideEnd,
        radius: new THREE.Vector3(
          horizontalRadius * 0.82,
          verticalRadius * 0.8,
          horizontalRadius * 0.78,
        ),
      });
    }
  }

  const centralClusterCount = options.architecture === 'spreading' ? 2 : 3;
  for (let index = 0; index < centralClusterCount; index += 1) {
    const heightProgress = (index + 1) / (centralClusterCount + 1);
    clusters.push({
      center: new THREE.Vector3(
        (random() - 0.5) * options.width * 0.12,
        options.height * (0.3 + heightProgress * 0.48),
        (random() - 0.5) * options.width * 0.12,
      ),
      radius: new THREE.Vector3(
        options.width * 0.24,
        options.height * shape.clusterHeight,
        options.width * 0.23,
      ),
    });
  }

  return { woodParts, clusters };
}

function appendLeaf(
  positions: number[],
  corners: number[],
  flexes: number[],
  normals: number[],
  uvs: number[],
  colors: number[],
  indices: number[],
  center: THREE.Vector3,
  cluster: FoliageCluster,
  palette: readonly string[],
  random: () => number,
) {
  const baseSize = 1.05 + random() * 0.48;
  const aspectRoll = random();
  const aspect = aspectRoll < 0.35
    ? 0.9 + random() * 0.16
    : aspectRoll < 0.75
      ? 0.65 + random() * 0.18
      : 1.12 + random() * 0.24;
  const halfWidth = baseSize;
  const halfHeight = baseSize * aspect;
  const roll = random() * Math.PI;
  const cos = Math.cos(roll);
  const sin = Math.sin(roll);
  const baseIndex = positions.length / 3;
  const relative = center.clone().sub(cluster.center);
  const clusterDistance = Math.sqrt(
    (relative.x / cluster.radius.x) ** 2
    + (relative.y / cluster.radius.y) ** 2
    + (relative.z / cluster.radius.z) ** 2,
  );
  const foliageFlex = THREE.MathUtils.smoothstep(clusterDistance, 0.08, 0.92) * 0.8;
  const outward = center.clone().sub(cluster.center).normalize();
  if (outward.lengthSq() < 0.1) outward.set(0, 1, 0);
  const color = new THREE.Color(palette[Math.floor(random() * palette.length)]);
  color.offsetHSL((random() - 0.5) * 0.015, 0, (random() - 0.5) * 0.035);
  const quadCorners = [
    [-halfWidth, -halfHeight],
    [halfWidth, -halfHeight],
    [halfWidth, halfHeight],
    [-halfWidth, halfHeight],
  ] as const;

  for (const [x, y] of quadCorners) {
    positions.push(center.x, center.y, center.z);
    corners.push(x * cos - y * sin, x * sin + y * cos);
    flexes.push(foliageFlex);
    normals.push(outward.x, outward.y, outward.z);
    colors.push(color.r, color.g, color.b);
  }
  uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
  indices.push(
    baseIndex, baseIndex + 1, baseIndex + 2,
    baseIndex, baseIndex + 2, baseIndex + 3,
  );
}

export function createProceduralBushGeometry(
  options: ProceduralBushOptions,
): ProceduralBushGeometry {
  const structureRandom = createRandom(options.seed ^ 0xa341316c);
  const leafRandom = createRandom(options.seed ^ 0xc8013ea4);
  const { woodParts, clusters } = createStructure(structureRandom, options);
  const wood = mergeGeometries(woodParts, false);
  woodParts.forEach((part) => part.dispose());
  if (!wood) throw new Error('덤불 가지 지오메트리 병합 실패');

  const positions: number[] = [];
  const corners: number[] = [];
  const flexes: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const leavesPerCluster = Math.round(LEAVES_PER_CLUSTER * options.leafDensity);
  const palette = options.paletteColors ?? BUSH_FOLIAGE_PALETTES[
    THREE.MathUtils.clamp(options.palette, 0, BUSH_FOLIAGE_PALETTES.length - 1)
  ];

  for (const cluster of clusters) {
    for (let index = 0; index < leavesPerCluster; index += 1) {
      const longitude = leafRandom() * Math.PI * 2;
      const vertical = leafRandom() * 2 - 1;
      const planarRadius = Math.sqrt(Math.max(0, 1 - vertical * vertical));
      const radial = Math.cbrt(0.16 + leafRandom() * 0.84);
      const center = cluster.center.clone().add(new THREE.Vector3(
        Math.cos(longitude) * planarRadius * radial * cluster.radius.x,
        vertical * radial * cluster.radius.y,
        Math.sin(longitude) * planarRadius * radial * cluster.radius.z,
      ));
      appendLeaf(
        positions,
        corners,
        flexes,
        normals,
        uvs,
        colors,
        indices,
        center,
        cluster,
        palette,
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
