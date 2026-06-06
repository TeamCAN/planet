import { planetSettings } from './constants';
import { WaterMaterial } from '@/features/graphic/materials/WaterMaterial';
import { useFrame, useThree } from '@react-three/fiber';
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { BallCollider, RigidBody } from '@react-three/rapier';
import { useCameraStore } from '../camera/stores/useCameraStore';
import { UnderwaterFog } from './UnderwaterFog';
import { useFBO } from '@react-three/drei';
import { COLLISION_GROUPS } from '@/global/constants';

const _waterRadius = planetSettings.radius + planetSettings.seaLevel;
const _waterSensorBias = 0.6;

interface WaterRendererProps {
  physics?: boolean;
  fog?: boolean;
}

const Water = ({ physics = true, fog = true }: WaterRendererProps) => {
  const waterRef = React.useRef<THREE.ShaderMaterial>(null);
  const meshRef = React.useRef<THREE.Mesh>(null);
  const cameraStore = useCameraStore();
  const { size, camera, gl, scene } = useThree();

  const renderTarget = useFBO(size.width, size.height, {
    depthBuffer: true,
    depthTexture: new THREE.DepthTexture(size.width, size.height),
  });

  const terrainLayer = useMemo(() => {
    const layers = new THREE.Layers();
    layers.set(0); 
    return layers;
  }, []);

  useFrame((state) => {
    if (!waterRef.current || !meshRef.current) return;
    const originalLayers = camera.layers.mask;
    const originalVisible = meshRef.current.visible;
    camera.layers.mask = terrainLayer.mask;
    meshRef.current.visible = false;

    const oldTarget = gl.getRenderTarget();
    gl.setRenderTarget(renderTarget);
    gl.render(scene, camera);

    gl.setRenderTarget(oldTarget);
    camera.layers.mask = originalLayers;
    meshRef.current.visible = originalVisible;

    const { uniforms } = waterRef.current;
    uniforms.uTime.value = state.clock.getElapsedTime();
    uniforms.uResolution.value.set(size.width, size.height);
    uniforms.cameraNear.value = camera.near;
    uniforms.cameraFar.value = camera.far;
    uniforms.tDepth.value = renderTarget.depthTexture;
    uniforms.uFoamThickness.value = 1.0;
  });

  const waterMesh = (
    <mesh
      ref={meshRef}
      receiveShadow
      onAfterRender={() => {
        if (waterRef.current) waterRef.current.uniforms.tDepth.value = null;
      }}
    >
      <sphereGeometry args={[_waterRadius, 64, 64]} />
      <WaterMaterial
        ref={waterRef}
        transparent
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );

  if (!physics) {
    return waterMesh;
  }

  return (
    <>
      {fog && <UnderwaterFog isUnderwater={cameraStore.isUnderWater} />}
      <RigidBody
        type="dynamic"
        gravityScale={0}
        name="waterCollider"
        colliders={false}
        onIntersectionEnter={(e) => {
          if (e.other.rigidBodyObject?.name === "playerCamera") cameraStore.setIsUnderWater(true);
        }}
        onIntersectionExit={(e) => {
          if (e.other.rigidBodyObject?.name === "playerCamera") cameraStore.setIsUnderWater(false);
        }}
      >
        <BallCollider args={[_waterRadius - _waterSensorBias]} sensor={true} collisionGroups={COLLISION_GROUPS.WATER} />
        {waterMesh}
      </RigidBody>
    </>
  );
};

export default function WaterRenderer(props: WaterRendererProps) {
  return <Water {...props} />;
}
