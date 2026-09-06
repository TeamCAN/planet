import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { createCloudShader } from '@/features/graphic/shader/tsl/cloudShader';
import { createCloudMaskMRT } from './cloudMask';

export interface CloudProps {
  position: [number, number, number];
  size?: [number, number];
  opacity?: number;
  seed?: number;
  speed?: number;
  roll?: number;
}

export default function Cloud({
  position,
  size = [240, 100],
  opacity = 0.28,
  seed = 0,
  speed = 0.018,
  roll = 0,
}: CloudProps) {
  const material = useMemo(() => {
    const shader = createCloudShader(seed, opacity, speed);
    const nextMaterial = new MeshBasicNodeMaterial({
      colorNode: shader.colorNode,
      opacityNode: shader.opacityNode,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.BackSide,
      fog: false,
      toneMapped: false,
    });
    nextMaterial.mrtNode = createCloudMaskMRT(shader.opacityNode);
    return nextMaterial;
  }, [seed, opacity, speed]);
  const quaternion = useMemo(() => {
    const normal = new THREE.Vector3(...position).normalize();
    const tangent = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      normal,
    );
    return tangent.multiply(
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll),
    );
  }, [position, roll]);
  const geometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const depth = Math.min(size[0], size[1]) * 0.36;

  useEffect(() => () => {
    material.dispose();
    geometry.dispose();
  }, [geometry, material]);

  return (
    <mesh
      name="procedural-cloud"
      position={position}
      quaternion={quaternion}
      scale={[size[0], size[1], depth]}
      geometry={geometry}
      material={material}
    />
  );
}
