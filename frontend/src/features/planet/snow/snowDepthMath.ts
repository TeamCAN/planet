import * as THREE from 'three';
import type { SnowDepthProjection, SnowTrailEvent } from './snowDepthBackend';

export interface PixelBounds {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
}

export interface ProjectedSnowTrail extends PixelBounds {
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
  readonly radius: number;
  readonly hardness: number;
}

export function mergePixelBounds(
  current: PixelBounds | null,
  next: PixelBounds,
): PixelBounds {
  if (!current) return next;
  return {
    xMin: Math.min(current.xMin, next.xMin),
    xMax: Math.max(current.xMax, next.xMax),
    yMin: Math.min(current.yMin, next.yMin),
    yMax: Math.max(current.yMax, next.yMax),
  };
}

const fromNdc = new THREE.Vector3();
const toNdc = new THREE.Vector3();

export function projectSnowTrail(
  event: SnowTrailEvent,
  projection: SnowDepthProjection,
  textureSize: number,
  orthoHalfSize: number,
): ProjectedSnowTrail | null {
  fromNdc.copy(event.fromWorld).applyMatrix4(projection.viewProjection);
  toNdc.copy(event.toWorld).applyMatrix4(projection.viewProjection);
  const ax = (fromNdc.x * 0.5 + 0.5) * textureSize;
  const ay = (fromNdc.y * 0.5 + 0.5) * textureSize;
  const bx = (toNdc.x * 0.5 + 0.5) * textureSize;
  const by = (toNdc.y * 0.5 + 0.5) * textureSize;
  const radius = event.radius / orthoHalfSize * textureSize * 0.5;
  if (radius < 0.5) return null;

  const xMin = Math.max(0, Math.floor(Math.min(ax, bx) - radius));
  const xMax = Math.min(textureSize - 1, Math.ceil(Math.max(ax, bx) + radius));
  const yMin = Math.max(0, Math.floor(Math.min(ay, by) - radius));
  const yMax = Math.min(textureSize - 1, Math.ceil(Math.max(ay, by) + radius));
  if (xMin > xMax || yMin > yMax) return null;

  return {
    ax,
    ay,
    bx,
    by,
    radius,
    hardness: THREE.MathUtils.clamp(event.hardness, 0, 0.999),
    xMin,
    xMax,
    yMin,
    yMax,
  };
}

export function stampProjectedTrail(
  target: Uint8Array,
  textureSize: number,
  trail: ProjectedSnowTrail,
): void {
  const radiusSquared = trail.radius * trail.radius;
  const abx = trail.bx - trail.ax;
  const aby = trail.by - trail.ay;
  const abLengthSquared = abx * abx + aby * aby;
  const inverseFalloff = 1 / Math.max(1e-4, 1 - trail.hardness);

  for (let y = trail.yMin; y <= trail.yMax; y += 1) {
    for (let x = trail.xMin; x <= trail.xMax; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      const t = abLengthSquared > 1e-8
        ? THREE.MathUtils.clamp(
          ((px - trail.ax) * abx + (py - trail.ay) * aby) / abLengthSquared,
          0,
          1,
        )
        : 0;
      const dx = px - (trail.ax + abx * t);
      const dy = py - (trail.ay + aby * t);
      const distanceSquared = dx * dx + dy * dy;
      if (distanceSquared > radiusSquared) continue;

      const normalizedDistance = Math.sqrt(distanceSquared) / trail.radius;
      const erase = normalizedDistance <= trail.hardness
        ? 0
        : smoothstep((normalizedDistance - trail.hardness) * inverseFalloff);
      const eraseByte = Math.floor(erase * 255);
      const index = y * textureSize + x;
      if (eraseByte < target[index]) target[index] = eraseByte;
    }
  }
}

export function packSnowDepthBytes(source: Uint8Array, target: Uint32Array): void {
  target.fill(0xffffffff);
  for (let index = 0; index < source.length; index += 1) {
    const packedIndex = index >>> 2;
    const shift = (index & 3) * 8;
    const mask = (0xff << shift) >>> 0;
    target[packedIndex] = (
      (target[packedIndex] & ~mask) | (source[index] << shift)
    ) >>> 0;
  }
}

export function unpackSnowDepthByte(source: Uint32Array, index: number): number {
  const packed = source[index >>> 2] ?? 0;
  return packed >>> ((index & 3) * 8) & 0xff;
}

function smoothstep(value: number): number {
  const clamped = THREE.MathUtils.clamp(value, 0, 1);
  return clamped * clamped * (3 - 2 * clamped);
}
