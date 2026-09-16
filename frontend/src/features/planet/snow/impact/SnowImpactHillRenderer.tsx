import * as THREE from 'three';
import { useMemo } from 'react';
import {
  IMPACT_HILL_ANGULAR_SEGMENTS,
  IMPACT_HILL_RADIAL_CELLS,
  getSnowImpactHillRadialNoise,
  isSnowImpactHillCellCarved,
  type SnowImpactHill,
  useSnowImpactHillStore,
} from './SnowImpactHillStore';
import { sampleSnowSurfaceRadius } from '../geometry/SnowGeometry';
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';

const RADIAL_SEGMENTS = IMPACT_HILL_RADIAL_CELLS + 1;
const RIDGE_WIDTH = 0.42;

function geometry(hill: SnowImpactHill) {
  const { position, radius, height: maxHeight, thickness } = hill;
  const up = position.clone().normalize();
  const ref = Math.abs(up.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3().crossVectors(ref, up).normalize();
  const side = new THREE.Vector3().crossVectors(up, tangent).normalize();
  const centerRadius = sampleSnowSurfaceRadius(position) + 0.15;
  const v: number[] = [];
  const indices: number[] = [];
  const innerRadius = Math.max(0.05, radius - thickness * 0.5);
  const outerRadius = radius + thickness * 0.5;
  for (let i = 0; i <= IMPACT_HILL_ANGULAR_SEGMENTS; i++) {
    const a = (i / IMPACT_HILL_ANGULAR_SEGMENTS) * Math.PI * 2;
    const noise = getSnowImpactHillRadialNoise(position, a);
    for (let ring = 0; ring < RADIAL_SEGMENTS; ring++) {
      const t = ring / (RADIAL_SEGMENTS - 1);
      const baseDistance = THREE.MathUtils.lerp(innerRadius, outerRadius, t);
      const distanceFromRidge = Math.abs(t - 0.5) * 2;
      const ridge = 1 - THREE.MathUtils.smoothstep(RIDGE_WIDTH, 1, distanceFromRidge);
      const isEdge = ring === 0 || ring === RADIAL_SEGMENTS - 1;
      const height = isEdge ? 0 : ridge * maxHeight;
      const distance = baseDistance * noise;
      const offset = tangent.clone().multiplyScalar(Math.sin(a) * distance)
        .add(side.clone().multiplyScalar(Math.cos(a) * distance));
      const d = up.clone().multiplyScalar(centerRadius).add(offset).normalize();
      const heightNoise = 1 + 0.18 * Math.sin(a * 5.0 + position.y * 0.019);
      const surfaceRadius = sampleSnowSurfaceRadius(d);
      const p = d.multiplyScalar(surfaceRadius + height * heightNoise);
      v.push(p.x, p.y, p.z);
    }
  }
  for (let i = 0; i < IMPACT_HILL_ANGULAR_SEGMENTS; i++) {
    const row = i * RADIAL_SEGMENTS;
    const next = (i + 1) * RADIAL_SEGMENTS;
    for (let ring = 0; ring < RADIAL_SEGMENTS - 1; ring++) {
      if (isSnowImpactHillCellCarved(hill, i, ring)) continue;
      indices.push(row + ring, row + ring + 1, next + ring,
        row + ring + 1, next + ring + 1, next + ring);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function Hill({ hill }: { hill: SnowImpactHill }) {
  const g = useMemo(() => geometry(hill), [hill]);
  return (
    <mesh
      ref={(mesh) => mesh?.layers.set(WATER_DEPTH_EXCLUDED_LAYER)}
      geometry={g}
      renderOrder={2}
    >
      <meshStandardMaterial color={hill.color} roughness={1} flatShading side={THREE.DoubleSide} />
    </mesh>
  );
}

export default function SnowImpactHillRenderer() {
  const hills = useSnowImpactHillStore((s) => s.hills);
  return <>{hills.map((hill) => <Hill key={hill.id} hill={hill} />)}</>;
}
