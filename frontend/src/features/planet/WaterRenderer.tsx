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
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { useEntryUiStore } from '@/scenes/stores/useEntryUiStore';
import { useProgressiveMeshCount } from './hooks/useProgressiveMeshCount';
import { useGpuPreparationRegistration } from '@/features/graphic/gpuPreparation/GpuPreparationRegistry';
import { prepareSceneInBatches } from '@/features/graphic/gpuPreparation/sceneBatchPreparation';
import type { WebGPURenderer } from 'three/webgpu';
import { registerSceneDepthPreparation } from '@/features/graphic/gpuPreparation/sceneViewPreparation';
import { withCameraView } from '@/features/graphic/gpuPreparation/landingScenePreparation';
import { yieldToLoadingTask } from '@/global/utils/loadingScheduler';

const DEPTH_ONLY_MATERIAL = new MeshBasicNodeMaterial({
  // This render target has a color attachment even though water samples only
  // its depth texture. WebGPU/Three r182 generates an empty WGSL OutputType
  // when colorWrite is false, so keep a valid fragment output.
  colorWrite: true,
  color: 0x000000,
  depthWrite: true,
  depthTest: true,
});
// 수심 패스는 깊이만 기록하므로 기본 material의 조명·그림자 노드 생성 제외
DEPTH_ONLY_MATERIAL.lights = false;

interface WaterRendererProps {
  physics?: boolean;
  /** Enables depth-based color and shoreline foam independently of physics. */
  depthEffects?: boolean;
  shouldRenderDepthPrepass?: () => boolean;
  /** Lobby miniatures can freeze wave time to avoid sub-pixel shimmer. */
  animated?: boolean;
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

function Water({
  physics = true,
  depthEffects = physics,
  shouldRenderDepthPrepass,
  animated = true,
}: WaterRendererProps) {
  const { gl, scene } = useThree();
  const get = useThree((state) => state.get);
  const registerGpuPreparation = useGpuPreparationRegistration();
  const runtime = useGraphicsRuntime();
  const depthEnabled = depthEffects && runtime.effective.values.water.depthEnabled;
  const rootRef = useRef<THREE.Group>(null);
  const worldScaleRef = useRef(new THREE.Vector3(1, 1, 1));
  const geometry = useMemo(() => new Geometry(), []);
  const chunks = geometry.waterGeometry;
  const meshCount = useProgressiveMeshCount(chunks.length);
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

  useLayoutEffect(() => {
    if (!depthEnabled || !renderTarget) return;
    let cancelled = false;
    const prepare = async (camera: THREE.Camera) => {
        if (useSceneStore.getState().currentScene === 'PLANET_SELECT') {
          while (!cancelled && scene.getObjectByName('preview-terrain-meshes')?.userData.prepared !== true) {
            await yieldToLoadingTask();
          }
        }
        if (cancelled) return;
        const view = camera.clone();
        const renderer = gl as unknown as WebGPURenderer;
        const withDepthPass = <T,>(operation: () => T) => {
          const layers = camera.layers.mask;
          const target = renderer.getRenderTarget();
          const mrt = renderer.getMRT();
          const override = scene.overrideMaterial;
          const shadowAutoUpdate = gl.shadowMap.autoUpdate;
          try {
            camera.layers.set(0);
            renderer.setRenderTarget(renderTarget);
            renderer.setMRT(null);
            scene.overrideMaterial = DEPTH_ONLY_MATERIAL;
            gl.shadowMap.autoUpdate = false;
            return withCameraView(camera, view, operation);
          } finally {
            renderer.setRenderTarget(target);
            renderer.setMRT(mrt);
            scene.overrideMaterial = override;
            gl.shadowMap.autoUpdate = shadowAutoUpdate;
            camera.layers.mask = layers;
          }
        };
        // Select 공개 후 첫 수심 패스에서 발생하던 shader 생성 비용 사전 분산
        await withDepthPass(() => prepareSceneInBatches(scene, camera, () => withDepthPass(() => renderer.compileAsync(scene, camera)), () => withDepthPass(() => renderer.render(scene, camera)), () => cancelled));
    };
    const unregisterDepth = registerSceneDepthPreparation(scene, prepare);
    const unregister = registerGpuPreparation?.({
      label: 'Water depth pass', meshes: [], reveal: () => undefined,
      prepare: () => prepare(get().camera),
    });
    return () => { cancelled = true; unregister?.(); unregisterDepth(); };
  }, [depthEnabled, renderTarget, registerGpuPreparation, get, gl, scene]);

  useFrame((state) => {
    const renderer = gl as unknown as WebGPURenderer;
    const camera = state.camera;
    camera.layers.enable(WATER_RENDER_LAYER);

    const depthPrepassActive = depthEnabled
      && useLoadingStore.getState().shaderStatus !== 'compiling'
      && (useSceneStore.getState().currentScene !== 'PLANET_SELECT' || useEntryUiStore.getState().previewReady)
      && (shouldRenderDepthPrepass?.() ?? true);

    if (depthPrepassActive && renderTarget) runtime.run(() => {
      const originalLayerMask = camera.layers.mask;
      const originalOverrideMaterial = scene.overrideMaterial;
      const originalShadowEnabled = gl.shadowMap.enabled;
      const originalShadowAutoUpdate = gl.shadowMap.autoUpdate;
      const oldTarget = gl.getRenderTarget();
      const oldMrt = renderer.getMRT();
      try {
        camera.layers.set(0);
        scene.overrideMaterial = DEPTH_ONLY_MATERIAL;
        // 정상 렌더의 수심 패스는 최적화 이전처럼 그림자 기능도 비활성화
        gl.shadowMap.enabled = false;
        gl.shadowMap.autoUpdate = false;
        gl.setRenderTarget(renderTarget);
        renderer.setMRT(null);
        gl.clear(true, true, true);
        gl.render(scene, camera);
      } finally {
        gl.setRenderTarget(oldTarget);
        renderer.setMRT(oldMrt);
        camera.layers.mask = originalLayerMask;
        scene.overrideMaterial = originalOverrideMaterial;
        gl.shadowMap.enabled = originalShadowEnabled;
        gl.shadowMap.autoUpdate = originalShadowAutoUpdate;
      }
    }, '물 깊이 패스');

    const currentMaterial = materialRef.current;
    if (!currentMaterial) return;
    currentMaterial.uniforms.uTime.value = animated ? state.clock.elapsedTime : 0;
    currentMaterial.uniforms.uResolution.value.set(depthWidth, depthHeight);
    currentMaterial.uniforms.tDepth.value = renderTarget?.depthTexture ?? depthTexture;
    currentMaterial.uniforms.uDepthEnabled.value = depthPrepassActive ? 1 : 0;
    if (rootRef.current) {
      rootRef.current.getWorldPosition(currentMaterial.uniforms.uPlanetCenter.value);
      rootRef.current.getWorldScale(worldScaleRef.current);
      currentMaterial.uniforms.uEffectScale.value = Math.max(0.001, worldScaleRef.current.x);
    }
  }, CULLING_PREPARE_FRAME_PRIORITY);

  return (
    <group ref={rootRef} name="preview-water-meshes" userData={{ prepared: meshCount === chunks.length }} dispose={null}>
      {chunks.slice(0, meshCount).map((chunkGeometry, index) => (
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
