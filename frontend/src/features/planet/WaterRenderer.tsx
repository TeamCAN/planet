import { WaterNodeMaterial } from '@/features/graphic/materials/WaterMaterial';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import Geometry from './Geometry';
import { useCullableGeometry } from './hooks/useCullableObject';
import { CULLING_PREPARE_FRAME_PRIORITY } from './culling/PlanetCullingRoot';
import { useGraphicsRuntime } from '@/features/graphic/settings/GraphicsRuntimeContext';
import {
  WATER_RENDER_LAYER,
} from './renderLayers';

const DEPTH_ONLY_MATERIAL = new MeshBasicNodeMaterial({
  colorWrite: false,
  depthWrite: true,
  depthTest: true,
});

interface WaterRendererProps {
  physics?: boolean;
}

interface WaterChunkProps {
  readonly geometry: THREE.BufferGeometry;
  readonly material: WaterNodeMaterial;
}

function WaterChunk({ geometry, material }: WaterChunkProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  useCullableGeometry(meshRef, geometry, { insideBehavior: 'show' });

  return (
    <mesh
      ref={(mesh) => {
        meshRef.current = mesh;
        mesh?.layers.set(WATER_RENDER_LAYER);
      }}
      geometry={geometry}
      material={material}
      receiveShadow
    />
  );
}

function Water({ physics = true }: WaterRendererProps) {
  const { gl, scene } = useThree();
  const runtime = useGraphicsRuntime();
  const depthEnabled = physics && runtime.effective.values.water.depthEnabled;
  const rootRef = useRef<THREE.Group>(null);
  const geometry = useMemo(() => new Geometry(), []);
  const chunks = geometry.waterGeometry;
  const [depthWidth, depthHeight] = depthEnabled ? runtime.effective.waterSize : [1, 1];
  const { depthTexture, renderTarget, material } = useMemo(() => {
    const depthTexture = new THREE.DepthTexture(depthWidth, depthHeight, THREE.UnsignedIntType);
    depthTexture.minFilter = THREE.NearestFilter;
    depthTexture.magFilter = THREE.NearestFilter;
    depthTexture.generateMipmaps = false;
    const renderTarget = depthEnabled ? new THREE.WebGLRenderTarget(depthWidth, depthHeight, {
      depthBuffer: true, depthTexture,
    }) : null;
    const material = new WaterNodeMaterial(depthTexture, depthEnabled);
    return { depthTexture, renderTarget, material };
  }, [depthWidth, depthHeight, depthEnabled]);
  const materialRef = useRef<WaterNodeMaterial | null>(null);
  useLayoutEffect(() => {
    materialRef.current = material;
    return () => { materialRef.current = null; };
  }, [material]);

  useEffect(() => () => {
    material.dispose();
    renderTarget?.dispose();
    depthTexture.dispose();
  }, [material, renderTarget, depthTexture]);

  useFrame((state) => {
    const camera = state.camera;
    camera.layers.enable(WATER_RENDER_LAYER);

    if (depthEnabled && renderTarget) runtime.run(() => {
      const originalLayerMask = camera.layers.mask;
      const originalOverrideMaterial = scene.overrideMaterial;
      const originalShadowAutoUpdate = gl.shadowMap.autoUpdate;
      const oldTarget = gl.getRenderTarget();
      try {
        camera.layers.set(0);
        scene.overrideMaterial = DEPTH_ONLY_MATERIAL;
        gl.shadowMap.autoUpdate = false;
        gl.setRenderTarget(renderTarget);
        gl.clear(true, true, true);
        gl.render(scene, camera);
      } finally {
        gl.setRenderTarget(oldTarget);
        camera.layers.mask = originalLayerMask;
        scene.overrideMaterial = originalOverrideMaterial;
        gl.shadowMap.autoUpdate = originalShadowAutoUpdate;
      }
    }, '물 깊이 패스');

    const currentMaterial = materialRef.current;
    if (!currentMaterial) return;
    currentMaterial.uniforms.uTime.value = state.clock.elapsedTime;
    currentMaterial.uniforms.uResolution.value.set(depthWidth, depthHeight);
    currentMaterial.uniforms.tDepth.value = renderTarget?.depthTexture ?? depthTexture;
    currentMaterial.uniforms.uDepthEnabled.value = depthEnabled ? 1 : 0;
    rootRef.current?.getWorldPosition(currentMaterial.uniforms.uPlanetCenter.value);
  }, CULLING_PREPARE_FRAME_PRIORITY);

  return (
    <group ref={rootRef} dispose={null}>
      {chunks.map((chunkGeometry, index) => (
        <WaterChunk
          key={index}
          geometry={chunkGeometry}
          material={material}
        />
      ))}
    </group>
  );
}

export default function WaterRenderer(props: WaterRendererProps) {
  return <Water {...props} />;
}
