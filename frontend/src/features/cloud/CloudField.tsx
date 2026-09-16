import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { float, vec3 } from 'three/tsl';
import { createCloudLayerShader } from '@/features/graphic/shader/tsl/cloudLayerShader';
import { calculateCloudTimeColors } from '@/features/graphic/shader/tsl/cloudNoise';
import { useTimeStore } from '@/features/time';
import { createCloudMaskMRT } from './cloudMask';

interface CloudFieldProps {
  radius?: number;
  opacity?: number;
  cameraCentered?: boolean;
  timeResponsive?: boolean;
}

interface CloudShellProps {
  radius: number;
  opacity: number;
  seed: number;
  rotation: [number, number, number];
  renderOrder: number;
  cameraCentered: boolean;
  timeResponsive: boolean;
}

interface CloudMaskShellProps {
  radius: number;
  opacity: number;
  cameraCentered: boolean;
  timeResponsive: boolean;
}

function CloudShell({
  radius,
  opacity,
  seed,
  rotation,
  renderOrder,
  cameraCentered,
  timeResponsive,
}: CloudShellProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const solarElevation = useTimeStore((state) => state.solarElevation);
  const isRising = useTimeStore((state) => state.isRising);
  const shader = useMemo(
    () => createCloudLayerShader(seed, opacity, cameraCentered),
    [cameraCentered, opacity, seed],
  );
  const shaderRef = useRef(shader);
  const material = useMemo(() => {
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
    return nextMaterial;
  }, [shader]);

  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    shaderRef.current = shader;
  }, [shader]);

  useEffect(() => {
    if (!timeResponsive) return;

    const cloudColors = calculateCloudTimeColors(solarElevation, isRising);

    const activeShader = shaderRef.current;
    activeShader.shadowColor.value.copy(cloudColors.shadowColor);
    activeShader.lightColor.value.copy(cloudColors.lightColor);
    activeShader.timeOpacity.value = cloudColors.opacity;
  }, [isRising, solarElevation, timeResponsive]);

  useFrame(({ camera }) => {
    if (cameraCentered && meshRef.current) meshRef.current.position.copy(camera.position);
  });

  return (
    <mesh ref={meshRef} rotation={rotation} material={material} renderOrder={renderOrder}>
      <icosahedronGeometry args={[radius, 5]} />
    </mesh>
  );
}

function CloudMaskShell({
  radius,
  opacity,
  cameraCentered,
  timeResponsive,
}: CloudMaskShellProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const solarElevation = useTimeStore((state) => state.solarElevation);
  const isRising = useTimeStore((state) => state.isRising);
  const shaders = useMemo(() => [
    createCloudLayerShader(2, opacity * 0.66, cameraCentered),
    createCloudLayerShader(11, opacity * 0.27, cameraCentered),
    createCloudLayerShader(23, opacity * 0.12, cameraCentered),
  ], [cameraCentered, opacity]);
  const material = useMemo(() => {
    const combinedOpacity = shaders[0].opacityNode.oneMinus()
      .mul(shaders[1].opacityNode.oneMinus())
      .mul(shaders[2].opacityNode.oneMinus())
      .oneMinus()
      .clamp(0, 1);
    const nextMaterial = new MeshBasicNodeMaterial({
      colorNode: vec3(0),
      opacityNode: float(0),
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.BackSide,
      fog: false,
      toneMapped: false,
    });
    nextMaterial.mrtNode = createCloudMaskMRT(combinedOpacity);
    return nextMaterial;
  }, [shaders]);

  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    if (!timeResponsive) return;
    const cloudOpacity = calculateCloudTimeColors(solarElevation, isRising).opacity;
    shaders.forEach((shader) => {
      shader.timeOpacity.value = cloudOpacity;
    });
  }, [isRising, shaders, solarElevation, timeResponsive]);

  useFrame(({ camera }) => {
    if (cameraCentered && meshRef.current) meshRef.current.position.copy(camera.position);
  });

  return (
    <mesh
      ref={meshRef}
      material={material}
      renderOrder={900}
      frustumCulled={false}
    >
      <icosahedronGeometry args={[radius, 5]} />
    </mesh>
  );
}

export default function CloudField({
  radius = 850,
  opacity = 0.2,
  cameraCentered = false,
  timeResponsive = true,
}: CloudFieldProps) {
  return (
    <group name="procedural-cloud-layer">
      <CloudShell
        radius={radius}
        opacity={opacity * 0.66}
        seed={2}
        rotation={[0, 0, 0]}
        renderOrder={-10}
        cameraCentered={cameraCentered}
        timeResponsive={timeResponsive}
      />
      <CloudShell
        radius={radius * 1.035}
        opacity={opacity * 0.27}
        seed={11}
        rotation={[0.04, 0.12, -0.025]}
        renderOrder={-11}
        cameraCentered={cameraCentered}
        timeResponsive={timeResponsive}
      />
      <CloudShell
        radius={radius * 1.075}
        opacity={opacity * 0.12}
        seed={23}
        rotation={[-0.035, -0.08, 0.045]}
        renderOrder={-12}
        cameraCentered={cameraCentered}
        timeResponsive={timeResponsive}
      />
      <CloudMaskShell
        radius={radius}
        opacity={opacity}
        cameraCentered={cameraCentered}
        timeResponsive={timeResponsive}
      />
    </group>
  );
}
