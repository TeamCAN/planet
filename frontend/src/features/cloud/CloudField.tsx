import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { createCloudLayerShader } from '@/features/graphics/shader/cloudLayerShader';

interface CloudFieldProps {
  radius?: number;
  opacity?: number;
}

interface CloudShellProps {
  radius: number;
  opacity: number;
  seed: number;
  rotation: [number, number, number];
}

function CloudShell({ radius, opacity, seed, rotation }: CloudShellProps) {
  const material = useMemo(() => {
    const shader = createCloudLayerShader(seed, opacity);
    return new MeshBasicNodeMaterial({
      ...shader,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.BackSide,
      fog: false,
      toneMapped: false,
    });
  }, [opacity, seed]);

  useEffect(() => () => material.dispose(), [material]);

  return (
    <mesh rotation={rotation} material={material} renderOrder={-10}>
      <icosahedronGeometry args={[radius, 5]} />
    </mesh>
  );
}

export default function CloudField({ radius = 850, opacity = 0.2 }: CloudFieldProps) {
  return (
    <group name="procedural-cloud-layer">
      <CloudShell radius={radius} opacity={opacity * 0.56} seed={2} rotation={[0, 0, 0]} />
      <CloudShell
        radius={radius * 1.035}
        opacity={opacity * 0.24}
        seed={11}
        rotation={[0.04, 0.12, -0.025]}
      />
      <CloudShell
        radius={radius * 1.075}
        opacity={opacity * 0.11}
        seed={23}
        rotation={[-0.035, -0.08, 0.045]}
      />
    </group>
  );
}
