import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { createCloudTransitionShader } from '@/features/graphic/shader/tsl/cloudTransitionShader';
import { createCloudMaskMRT } from './cloudMask';

interface CloudLaunchTransitionProps {
  active: boolean;
  duration: number;
}

const cameraDirection = new THREE.Vector3();

export default function CloudLaunchTransition({
  active,
  duration,
}: CloudLaunchTransitionProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const startRef = useRef(0);
  const shader = useMemo(() => createCloudTransitionShader(), []);
  const shaderRef = useRef(shader);
  const material = useMemo(() => {
    const nextMaterial = new MeshBasicNodeMaterial({
      colorNode: shader.colorNode,
      opacityNode: shader.opacityNode,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    nextMaterial.mrtNode = createCloudMaskMRT(shader.opacityNode);
    return nextMaterial;
  }, [shader]);

  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    shaderRef.current = shader;
  }, [shader]);
  useEffect(() => {
    if (active) startRef.current = performance.now();
  }, [active]);

  useFrame(({ camera, size }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    mesh.visible = active;
    if (!active) return;

    const elapsed = performance.now() - startRef.current;
    const progress = THREE.MathUtils.clamp(elapsed / duration, 0, 1);
    shaderRef.current.progress.value = progress;
    shaderRef.current.aspect.value = size.width / Math.max(1, size.height);

    camera.getWorldDirection(cameraDirection);
    mesh.position.copy(camera.position).addScaledVector(cameraDirection, 2);
    mesh.quaternion.copy(camera.quaternion);
    if (camera instanceof THREE.PerspectiveCamera) {
      const height = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * 4;
      mesh.scale.set(height * camera.aspect * 0.5, height * 0.5, 1);
    }
  });

  return (
    <mesh ref={meshRef} material={material} renderOrder={1000} frustumCulled={false} visible={false}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}
