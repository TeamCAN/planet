import { WaterNodeMaterial } from '@/features/graphic/materials/WaterMaterial';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { useFBO } from '@react-three/drei';
import Geometry from './Geometry';
import { useCullableGeometry } from './hooks/useCullableObject';
import { CULLING_PREPARE_FRAME_PRIORITY } from './culling/PlanetCullingRoot';
import { getRendererBackendName } from '@/features/graphic/renderer/rendererCapabilities';
import {
  WATER_RENDER_LAYER,
} from './renderLayers';

// The depth texture is sampled for broad shoreline/refraction effects, so a
// full-resolution pass adds substantial GPU cost without a visible benefit.
// Keeping this stable and moderately sized also avoids transition-time stalls.
const DEPTH_PASS_SCALE = 0.6;
const DEPTH_ONLY_MATERIAL = new MeshBasicNodeMaterial({
  colorWrite: false,
  depthWrite: true,
  depthTest: true,
});

interface WaterRendererProps {
  physics?: boolean;
  shouldRenderDepthPrepass?: () => boolean;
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

function Water({ physics = true, shouldRenderDepthPrepass }: WaterRendererProps) {
  const { size, camera, gl, scene } = useThree();
  const supportsDepthPrepass = getRendererBackendName(
    gl as unknown as WebGPURenderer,
  ) === 'webgpu';
  const rootRef = useRef<THREE.Group>(null);
  const worldScaleRef = useRef(new THREE.Vector3(1, 1, 1));
  const geometry = useMemo(() => new Geometry(), []);
  const chunks = geometry.waterGeometry;
  const depthWidth = Math.max(1, Math.floor(size.width * DEPTH_PASS_SCALE));
  const depthHeight = Math.max(1, Math.floor(size.height * DEPTH_PASS_SCALE));
  const depthTexture = useMemo(() => {
    const created = new THREE.DepthTexture(depthWidth, depthHeight, THREE.UnsignedIntType);
    created.minFilter = THREE.NearestFilter;
    created.magFilter = THREE.NearestFilter;
    created.generateMipmaps = false;
    return created;
  }, [depthWidth, depthHeight]);
  const renderTarget = useFBO(depthWidth, depthHeight, {
    depthBuffer: true,
    depthTexture,
  });
  const material = useMemo(() => new WaterNodeMaterial(depthTexture), [depthTexture]);

  useEffect(() => () => material.dispose(), [material]);

  useFrame((state) => {
    camera.layers.enable(WATER_RENDER_LAYER);

    const depthPrepassActive = physics
      && supportsDepthPrepass
      && (shouldRenderDepthPrepass?.() ?? true);

    if (depthPrepassActive) {
      const originalLayerMask = camera.layers.mask;
      const originalOverrideMaterial = scene.overrideMaterial;
      const originalShadowEnabled = gl.shadowMap.enabled;
      const originalShadowAutoUpdate = gl.shadowMap.autoUpdate;
      const oldTarget = gl.getRenderTarget();
      camera.layers.set(0);
      scene.overrideMaterial = DEPTH_ONLY_MATERIAL;
      // WebGPU can retain shadow nodes whose depth target was recreated while
      // changing scenes. The water depth pass does not need lighting or shadows,
      // so keep shadow rendering completely out of this nested render.
      gl.shadowMap.enabled = false;
      gl.shadowMap.autoUpdate = false;
      gl.setRenderTarget(renderTarget);
      gl.clear(true, true, true);

      try {
        gl.render(scene, camera);
      } finally {
        gl.setRenderTarget(oldTarget);
        camera.layers.mask = originalLayerMask;
        scene.overrideMaterial = originalOverrideMaterial;
        gl.shadowMap.enabled = originalShadowEnabled;
        gl.shadowMap.autoUpdate = originalShadowAutoUpdate;
      }
    }

    material.uniforms.uTime.value = state.clock.getElapsedTime();
    material.uniforms.uResolution.value.set(depthWidth, depthHeight);
    material.uniforms.tDepth.value = renderTarget.depthTexture ?? depthTexture;
    material.uniforms.uDepthEnabled.value = depthPrepassActive ? 1 : 0;
    if (rootRef.current) {
      rootRef.current.getWorldPosition(material.uniforms.uPlanetCenter.value);
      rootRef.current.getWorldScale(worldScaleRef.current);
      material.uniforms.uEffectScale.value = Math.max(0.001, worldScaleRef.current.x);
    }
  }, CULLING_PREPARE_FRAME_PRIORITY);

  return (
    <group ref={rootRef}>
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
