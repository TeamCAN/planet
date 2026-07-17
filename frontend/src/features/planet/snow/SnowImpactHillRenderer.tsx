import * as THREE from 'three';
import { useSnowImpactHillStore } from './SnowImpactHillStore';
import { sampleSnowSurfaceRadius } from './snowGeometry';

const RADIAL_SEGMENTS = 9;
const ANGULAR_SEGMENTS = 56;
const INNER_RADIUS_RATIO = 0.75;
const OUTER_RADIUS_RATIO = 1.35;
const RIDGE_WIDTH = 0.42;

function geometry(position: THREE.Vector3, radius: number, maxHeight: number) {
  const up = position.clone().normalize();
  const ref = Math.abs(up.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3().crossVectors(ref, up).normalize();
  const side = new THREE.Vector3().crossVectors(up, tangent).normalize();
  const centerRadius = sampleSnowSurfaceRadius(position) + 0.15;
  const v: number[] = [];
  const indices: number[] = [];
  const innerRadius = radius * INNER_RADIUS_RATIO;
  const outerRadius = radius * OUTER_RADIUS_RATIO;
  for (let i = 0; i <= ANGULAR_SEGMENTS; i++) {
    const a = (i / ANGULAR_SEGMENTS) * Math.PI * 2;
    const noise = 1 + 0.12 * Math.sin(a * 3.0 + position.x * 0.017)
      + 0.06 * Math.sin(a * 7.0 + position.z * 0.023);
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
  for (let i = 0; i < ANGULAR_SEGMENTS; i++) {
    const row = i * RADIAL_SEGMENTS;
    const next = (i + 1) * RADIAL_SEGMENTS;
    for (let ring = 0; ring < RADIAL_SEGMENTS - 1; ring++) {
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

function Hill({ position, radius, height, color }: { position: THREE.Vector3; radius: number; height: number; color: string }) {
  const g = geometry(position, radius, height);
  return <mesh geometry={g} renderOrder={2}><meshStandardMaterial color={color} roughness={1} flatShading side={THREE.DoubleSide} /></mesh>;
}

export default function SnowImpactHillRenderer() {
  const hills = useSnowImpactHillStore((s) => s.hills);
  const height = useSnowImpactHillStore((s) => s.height);
  return <>{hills.map((h) => <Hill key={h.id} position={h.position} radius={h.radius} height={height} color={h.color} />)}</>;
}
