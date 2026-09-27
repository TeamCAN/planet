import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROCK_PALETTES } from '../config/rockPalette';

export type RockShape =
  | 'boulder'
  | 'slab'
  | 'spire'
  | 'mound'
  | 'cluster'
  | 'glacial';

export interface ProceduralRockOptions {
  readonly seed: number;
  readonly shape: RockShape;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly irregularity: number;
  readonly detail: number;
  readonly pieceCount: number;
  readonly palette: number;
  readonly paletteColors?: { readonly low: string; readonly high: string };
}

function createRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = Math.imul(state ^ (state >>> 15), 1 | state);
    state ^= state + Math.imul(state ^ (state >>> 7), 61 | state);
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
}

function directionalNoise(x: number, y: number, z: number, seed: number) {
  const phase = (seed >>> 0) * 0.000001;
  const broad = Math.sin(x * 3.17 + y * 4.73 + z * 2.41 + phase);
  const medium = Math.sin(x * 7.31 - y * 5.93 + z * 6.17 + phase * 1.7);
  const fine = Math.sin(x * 13.7 + y * 11.3 - z * 9.1 + phase * 2.3);
  return broad * 0.55 + medium * 0.3 + fine * 0.15;
}

function getPieceScale(
  options: ProceduralRockOptions,
  pieceIndex: number,
  random: () => number,
) {
  if (options.shape === 'cluster') {
    const size = pieceIndex === 0 ? 0.72 : 0.38 + random() * 0.22;
    return new THREE.Vector3(
      options.width * size,
      options.height * (size * (0.8 + random() * 0.35)),
      options.depth * size,
    );
  }
  if (options.shape === 'mound') {
    const size = pieceIndex === 0 ? 0.68 : 0.34 + random() * 0.18;
    return new THREE.Vector3(
      options.width * size,
      options.height * size * (0.9 + random() * 0.28),
      options.depth * size * (0.9 + random() * 0.22),
    );
  }
  if (options.shape === 'glacial') {
    const centerDistance = Math.abs(pieceIndex - (options.pieceCount - 1) * 0.5);
    const centerFactor = 1 - centerDistance / Math.max(1, options.pieceCount * 0.5);
    return new THREE.Vector3(
      options.width * (0.32 + random() * 0.14),
      options.height * (0.44 + centerFactor * 0.25 + random() * 0.14),
      options.depth * (0.32 + random() * 0.15),
    );
  }
  return new THREE.Vector3(options.width, options.height, options.depth);
}

function shapeVerticalProfile(shape: RockShape, normalizedY: number) {
  if (shape === 'spire') return 0.3 + (1 - normalizedY) * 0.54;
  if (shape === 'mound') return 0.86 + (1 - normalizedY) * 0.18;
  if (shape === 'slab') return 0.92 + (1 - Math.abs(normalizedY)) * 0.12;
  if (shape === 'glacial') return 0.74 + (1 - normalizedY) * 0.2;
  return 0.86 + (1 - normalizedY) * 0.2;
}

function colorSurface(
  geometry: THREE.BufferGeometry,
  palette: { readonly low: string; readonly high: string },
  seed: number,
) {
  const positions = geometry.getAttribute('position');
  const colors = new Float32Array(positions.count * 3);
  const low = new THREE.Color(palette.low);
  const high = new THREE.Color(palette.high);
  const color = new THREE.Color();
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  const height = Math.max(0.001, (bounds?.max.y ?? 1) - (bounds?.min.y ?? 0));

  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const y = positions.getY(index);
    const z = positions.getZ(index);
    const vertical = (y - (bounds?.min.y ?? 0)) / height;
    const variation = directionalNoise(x * 0.11, y * 0.11, z * 0.11, seed);
    const blend = THREE.MathUtils.clamp(0.42 + vertical * 0.18 + variation * 0.06, 0, 1);
    color.copy(low).lerp(high, blend);
    colors[index * 3] = color.r;
    colors[index * 3 + 1] = color.g;
    colors[index * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function transformPiece(
  geometry: THREE.BufferGeometry,
  options: ProceduralRockOptions,
  pieceIndex: number,
  random: () => number,
) {
  if (options.pieceCount <= 1) return;

  if (options.shape === 'glacial') {
    const angle = pieceIndex * 2.3999632297 + random() * 0.3;
    const distance = pieceIndex === 0 ? 0 : options.width * (0.11 + random() * 0.055);
    geometry.rotateY(angle + (random() - 0.5) * 0.22);
    geometry.rotateZ((random() - 0.5) * 0.08);
    geometry.translate(
      Math.cos(angle) * distance,
      random() * options.height * 0.035,
      Math.sin(angle) * distance,
    );
    return;
  }

  const angle = pieceIndex * 2.3999632297 + random() * 0.45;
  const distance = pieceIndex === 0 ? 0 : options.width * (0.16 + random() * 0.1);
  geometry.rotateY(angle + (random() - 0.5) * 0.7);
  geometry.rotateZ((random() - 0.5) * 0.16);
  geometry.translate(
    Math.cos(angle) * distance,
    pieceIndex === 0 ? 0 : random() * options.height * 0.04,
    Math.sin(angle) * distance,
  );
}

function createRockPiece(
  options: ProceduralRockOptions,
  pieceIndex: number,
  random: () => number,
) {
  const base = new THREE.IcosahedronGeometry(1, options.detail);
  const geometry = base.index ? base.toNonIndexed() : base;
  if (geometry !== base) base.dispose();
  const position = geometry.getAttribute('position');
  const pieceScale = getPieceScale(options, pieceIndex, random);
  const seed = options.seed ^ Math.imul(pieceIndex + 1, 0x9e3779b9);
  const point = new THREE.Vector3();
  let minimumY = Infinity;

  for (let index = 0; index < position.count; index += 1) {
    point.fromBufferAttribute(position, index).normalize();
    const noise = directionalNoise(point.x, point.y, point.z, seed);
    const radial = 1 + noise * options.irregularity;
    const horizontalProfile = shapeVerticalProfile(options.shape, point.y);
    const lean = options.shape === 'spire'
      ? Math.pow((point.y + 1) * 0.5, 2) * pieceScale.x * 0.28
      : 0;
    const x = point.x * radial * pieceScale.x * 0.5 * horizontalProfile + lean;
    let y = point.y * radial * pieceScale.y * 0.5;
    const z = point.z * radial * pieceScale.z * 0.5 * horizontalProfile;
    if (options.shape === 'slab') {
      const layerHeight = pieceScale.y * 0.16;
      y = Math.round(y / layerHeight) * layerHeight;
    }
    if (options.shape === 'glacial' && point.y > 0.38) {
      const capHeight = pieceScale.y * (0.27 + noise * 0.018);
      y = Math.min(y, capHeight);
    }
    position.setXYZ(index, x, y, z);
    minimumY = Math.min(minimumY, y);
  }

  // 지면에 묻히는 하단부를 눌러 안정적인 접지면 생성
  const flattenHeight = pieceScale.y * 0.13;
  for (let index = 0; index < position.count; index += 1) {
    const y = position.getY(index);
    const flattenedY = y < minimumY + flattenHeight
      ? THREE.MathUtils.lerp(minimumY, y, 0.22)
      : y;
    position.setY(index, flattenedY - minimumY);
  }

  transformPiece(geometry, options, pieceIndex, random);

  position.needsUpdate = true;
  geometry.computeVertexNormals();
  const palette = options.paletteColors ?? ROCK_PALETTES[
    THREE.MathUtils.clamp(options.palette, 0, ROCK_PALETTES.length - 1)
  ];
  colorSurface(geometry, palette, seed);
  return geometry;
}

export function createProceduralRockGeometry(options: ProceduralRockOptions) {
  const random = createRandom(options.seed ^ 0x6a09e667);
  const pieces = Array.from(
    { length: Math.max(1, options.pieceCount) },
    (_, index) => createRockPiece(options, index, random),
  );
  const geometry = pieces.length === 1 ? pieces[0] : mergeGeometries(pieces, false);
  if (!geometry) {
    pieces.forEach((piece) => piece.dispose());
    throw new Error('바위 지오메트리 병합 실패');
  }
  if (pieces.length > 1) pieces.forEach((piece) => piece.dispose());
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
