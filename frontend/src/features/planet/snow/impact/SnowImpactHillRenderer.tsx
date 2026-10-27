import * as THREE from 'three';
import { useEffect, useLayoutEffect, useMemo } from 'react';
import { updateImpactHillHeight } from './impactHillHeight';
import { useTexture } from '@react-three/drei';
import {
  IMPACT_HILL_ANGULAR_SEGMENTS,
  IMPACT_HILL_RADIAL_CELLS,
  getSnowImpactHillClusters,
  getSnowImpactHillRadialNoise,
  type SnowImpactHill,
  useSnowImpactHillStore,
} from './SnowImpactHillStore';
import { sampleSnowSurfaceRadius } from '../geometry/SnowGeometry';
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';
import { SnowSurfaceMaterial } from '@/features/graphic/materials/SnowSurfaceMaterial';
import { snowGlobePalette } from '@/features/graphic/visualPalette';
import { snowShellSettings } from '../config/constants';

const RADIAL_SEGMENTS = IMPACT_HILL_RADIAL_CELLS + 1;

function geometry(hill: Pick<SnowImpactHill, 'id' | 'radius' | 'height' | 'thickness' | 'position'>) {
  const { position } = hill;
  const up = position.clone().normalize();
  const ref = Math.abs(up.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3().crossVectors(ref, up).normalize();
  const side = new THREE.Vector3().crossVectors(up, tangent).normalize();
  const centerRadius = sampleSnowSurfaceRadius(position) + 0.15;
  const v: number[] = [];
  const snowable: number[] = [];
  const impactHeight: number[] = [];
  const indices: number[] = [];
  const clusters = getSnowImpactHillClusters(hill);
  for (const cluster of clusters) {
    const cosRotation = Math.cos(cluster.rotation);
    const sinRotation = Math.sin(cluster.rotation);
    for (let i = 0; i <= IMPACT_HILL_ANGULAR_SEGMENTS; i++) {
      const a = (i / IMPACT_HILL_ANGULAR_SEGMENTS) * Math.PI * 2;
      const noise = getSnowImpactHillRadialNoise(cluster, a);
      for (let ring = 0; ring < RADIAL_SEGMENTS; ring++) {
        const t = ring / (RADIAL_SEGMENTS - 1);
        const ellipseX = Math.sin(a) * cluster.radiusX * t * noise;
        const ellipseY = Math.cos(a) * cluster.radiusY * t * noise;
        const localX = cluster.centerX + ellipseX * cosRotation - ellipseY * sinRotation;
        const localY = cluster.centerY + ellipseX * sinRotation + ellipseY * cosRotation;
        const d = new THREE.Vector3().copy(up).multiplyScalar(centerRadius)
          .addScaledVector(tangent, localX).addScaledVector(side, localY).normalize();
        const profile = ring === RADIAL_SEGMENTS - 1 ? 0 : Math.cos(t * Math.PI * 0.5) ** 1.35;
        const heightNoise = 1 + 0.14 * t * Math.sin(a * 5 + cluster.noisePhase);
        const vertexImpactHeight = cluster.height * profile * heightNoise;
        const surfaceRadius = sampleSnowSurfaceRadius(d, 0);
        const p = d.multiplyScalar(surfaceRadius + vertexImpactHeight);
        v.push(p.x, p.y, p.z);
        snowable.push(profile);
        impactHeight.push(vertexImpactHeight);
      }
    }
  }
  const clusterVertexCount = (IMPACT_HILL_ANGULAR_SEGMENTS + 1) * RADIAL_SEGMENTS;
  for (let clusterIndex = 0; clusterIndex < clusters.length; clusterIndex++) {
    const clusterOffset = clusterIndex * clusterVertexCount;
    for (let i = 0; i < IMPACT_HILL_ANGULAR_SEGMENTS; i++) {
      const row = clusterOffset + i * RADIAL_SEGMENTS;
      const next = row + RADIAL_SEGMENTS;
      for (let ring = 0; ring < RADIAL_SEGMENTS - 1; ring++) {
        indices.push(row + ring, next + ring, row + ring + 1,
          row + ring + 1, next + ring, next + ring + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('aSnowable', new THREE.Float32BufferAttribute(snowable, 1));
  g.setAttribute('aImpactHeight', new THREE.Float32BufferAttribute(impactHeight, 1));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function Hill({ hill, material }: { hill: SnowImpactHill; material: SnowSurfaceMaterial }) {
  const { id, radius, height, thickness, position: { x, y, z } } = hill;
  const shape = useMemo(() => ({ id, radius, height: 1, thickness, position: new THREE.Vector3(x, y, z) }), [id, radius, thickness, x, y, z]);
  const g = useMemo(() => geometry(shape), [shape]);
  useLayoutEffect(() => updateImpactHillHeight(g, height), [g, height]);
  useEffect(() => () => g.dispose(), [g]);
  return (
    <mesh
      matrixAutoUpdate={false}
      ref={(mesh) => mesh?.layers.set(WATER_DEPTH_EXCLUDED_LAYER)}
      geometry={g}
      material={material}
      renderOrder={2}
    />
  );
}

export default function SnowImpactHillRenderer() {
  const hills = useSnowImpactHillStore((s) => s.hills);
  const loadedSnowTexture = useTexture('/assets/textures/snow/snow-surface.png');
  const snowTexture = useMemo(() => {
    const texture = loadedSnowTexture.clone();
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.MirroredRepeatWrapping;
    texture.wrapT = THREE.MirroredRepeatWrapping;
    texture.needsUpdate = true;
    return texture;
  }, [loadedSnowTexture]);
  const material = useMemo(() => new SnowSurfaceMaterial({
    snowColor: snowGlobePalette.snow,
    roughness: 0.95,
    metalness: 0,
    snowTexture,
    snowTextureScale: 0.035,
    maxSnowHeight: snowShellSettings.maxSnowHeight,
    carveDepth: 1,
    impactHeightAttribute: true,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  }), [snowTexture]);

  useEffect(() => () => {
    material.dispose();
    snowTexture.dispose();
  }, [material, snowTexture]);

  return <>{hills.map((hill) => <Hill key={hill.id} hill={hill} material={material} />)}</>;
}
