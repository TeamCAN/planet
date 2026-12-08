import { WaterNodeMaterial } from '@/features/graphic/materials/WaterMaterial';
import { useFrame, useThree } from '@react-three/fiber';
import { isObjectHierarchyVisible } from '@/global/utils/objectHierarchyVisible';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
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
import { WaterDepthCache } from './waterDepthCache';
import { WaterPassVisibility } from './waterPassVisibility';
import { createWaterDepthCandidates } from './waterDepthCandidates';
import { recordCpuCounter } from '@/global/utils/cpuFrameProfiler';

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
  terrainChunks?: readonly THREE.BufferGeometry[];
  palette?: { water: string; deepWater: string; foam: string };
  opacity?: number;
  renderOrder?: number;
  /** Enables depth-based color and shoreline foam independently of physics. */
  depthEffects?: boolean;
  shouldRenderDepthPrepass?: () => boolean;
  /** Lobby miniatures can freeze wave time to avoid sub-pixel shimmer. */
  animated?: boolean;
}

interface WaterChunkProps {
  readonly geometry: THREE.BufferGeometry;
  readonly material: WaterNodeMaterial;
  readonly renderOrder: number;
}

function WaterChunk({ geometry, material, renderOrder }: WaterChunkProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  useCullableGeometry(meshRef, geometry, { insideBehavior: 'show', frustumCulling: true });

  return (
    <mesh
      matrixAutoUpdate={false}
      ref={(mesh) => {
        meshRef.current = mesh;
        mesh?.layers.set(WATER_RENDER_LAYER);
      }}
      geometry={geometry}
      material={material}
      renderOrder={renderOrder}
      receiveShadow
    />
  );
}

function Water({
  physics = true,
  terrainChunks,
  palette,
  opacity = 0.98,
  renderOrder = 0,
  depthEffects = physics,
  shouldRenderDepthPrepass,
  animated = true,
}: WaterRendererProps) {
  const { gl, scene, size } = useThree();
  const get = useThree((state) => state.get);
  const registerGpuPreparation = useGpuPreparationRegistration();
  const runtime = useGraphicsRuntime();
  const depthEnabled = depthEffects && (
    runtime.effective.values.water.depthEnabled
    || (terrainChunks !== undefined && runtime.effective.backend === 'webgpu')
  );
  const rootRef = useRef<THREE.Group>(null);
  const worldScaleRef = useRef(new THREE.Vector3(1, 1, 1));
  const geometry = useMemo(() => new Geometry(), []);
  const chunks = geometry.waterGeometry;
  const depthScene = useMemo(() => {
    if (!depthEnabled) return null;
    const scene = new THREE.Scene();
    scene.name = 'water-depth-scene';
    const root = new THREE.Group();
    root.matrixAutoUpdate = false;
    for (const terrain of terrainChunks ?? geometry.snowyPlanetGeometry) {
      root.add(new THREE.Mesh(terrain, DEPTH_ONLY_MATERIAL));
    }
    scene.add(root);
    return { scene, root, updateCandidates: createWaterDepthCandidates(root, terrainChunks ?? geometry.snowyPlanetGeometry) };
  }, [depthEnabled, geometry, terrainChunks]);
  const depthRootRef = useRef<THREE.Group | null>(null);
  useLayoutEffect(() => {
    depthRootRef.current = depthScene?.root ?? null;
  }, [depthScene]);
  const meshCount = useProgressiveMeshCount(chunks.length);
  const [depthWidth, depthHeight] = depthEnabled
    ? runtime.effective.values.water.depthEnabled
      ? runtime.effective.waterSize
      : [Math.max(1, Math.min(2048, Math.floor(size.width * 0.5))), Math.max(1, Math.min(2048, Math.floor(size.height * 0.5)))]
    : [1, 1];
  const { depthTexture, renderTarget, material } = useMemo(() => {
    const depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    depthTexture.minFilter = THREE.NearestFilter;
    depthTexture.magFilter = THREE.NearestFilter;
    depthTexture.generateMipmaps = false;
    const renderTarget = depthEnabled ? new THREE.WebGLRenderTarget(1, 1, {
      depthBuffer: true, depthTexture,
    }) : null;
    const material = new WaterNodeMaterial(depthTexture, depthEnabled, terrainChunks !== undefined, opacity);
    if (palette) {
      material.uniforms.uColor.value.set(palette.water);
      material.uniforms.uDeepColor.value.set(palette.deepWater);
      material.uniforms.uFoamColor.value.set(palette.foam);
      material.uniforms.uDepthColorDistance.value = 5;
      material.uniforms.uFoamThickness.value = 0.035;
      material.uniforms.uFoamReach.value = 1.6;
    }
    return { depthTexture, renderTarget, material };
  }, [depthEnabled, opacity, palette, terrainChunks]);
  const materialRef = useRef<WaterNodeMaterial | null>(null);
  const depthCache = useMemo(() => new WaterDepthCache(), []);
  const waterVisibility = useMemo(() => new WaterPassVisibility(), []);
  useLayoutEffect(() => {
    // Retain the prepared material graph and depth task when only size changes.
    renderTarget?.setSize(depthWidth, depthHeight);
    depthCache.invalidate();
  }, [depthCache, depthScene, renderTarget, depthWidth, depthHeight]);
  useLayoutEffect(() => {
    materialRef.current = material;
    return () => { materialRef.current = null; };
  }, [material]);

  useEffect(() => () => {
    material.dispose();
    renderTarget?.dispose();
    depthTexture.dispose();
  }, [material, renderTarget, depthTexture]);

  const syncDepthTransform = useCallback(() => {
    const root = rootRef.current;
    const depthRoot = depthRootRef.current;
    if (!root || !depthRoot) return;
    root.updateWorldMatrix(true, false);
    depthRoot.matrix.copy(root.matrixWorld);
    depthRoot.matrixWorldNeedsUpdate = true;
  }, []);

  useLayoutEffect(() => {
    if (!depthEnabled || !renderTarget || !depthScene) return;
    const depth = depthScene;
    let cancelled = false;
    const prepare = async (camera: THREE.Camera) => {
        if (useSceneStore.getState().currentScene === 'PLANET_SELECT') {
          while (!cancelled && scene.getObjectByName('preview-terrain-meshes')?.userData.prepared !== true) {
            await yieldToLoadingTask();
          }
        }
        if (cancelled) return;
        depth.root.children.forEach(mesh => { mesh.visible = true; });
        syncDepthTransform();
        const view = camera.clone();
        const renderer = gl as unknown as WebGPURenderer;
        const withDepthPass = <T,>(operation: () => T) => {
          depthCache.invalidate();
          const layers = camera.layers.mask;
          const target = renderer.getRenderTarget();
          const mrt = renderer.getMRT();
          const shadowAutoUpdate = gl.shadowMap.autoUpdate;
          try {
            camera.layers.set(0);
            renderer.setRenderTarget(renderTarget);
            renderer.setMRT(null);
            gl.shadowMap.autoUpdate = false;
            return withCameraView(camera, view, operation);
          } finally {
            depthCache.invalidate();
            renderer.setRenderTarget(target);
            renderer.setMRT(mrt);
            gl.shadowMap.autoUpdate = shadowAutoUpdate;
            camera.layers.mask = layers;
          }
        };
        // Select 공개 후 첫 수심 패스에서 발생하던 shader 생성 비용 사전 분산
        await withDepthPass(() => prepareSceneInBatches(depth.scene, camera, null, () => withDepthPass(() => renderer.render(depth.scene, camera)), () => cancelled));
    };
    const unregisterDepth = registerSceneDepthPreparation(scene, prepare);
    const unregister = registerGpuPreparation?.({
      label: 'Water depth pass', meshes: [], reveal: () => undefined,
      prepare: () => prepare(get().camera),
    });
    return () => { cancelled = true; unregister?.(); unregisterDepth(); };
  }, [depthEnabled, renderTarget, registerGpuPreparation, get, gl, scene, depthScene, syncDepthTransform, depthCache]);

  useFrame((state) => {
    if (!rootRef.current || !isObjectHierarchyVisible(rootRef.current)) {
      depthCache.invalidate();
      return;
    }
    const renderer = gl as unknown as WebGPURenderer;
    const camera = state.camera;
    camera.layers.enable(WATER_RENDER_LAYER);

    if (depthEnabled) rootRef.current?.updateWorldMatrix(true, false);
    const waterContributes = !depthEnabled || !rootRef.current || waterVisibility.contributes(camera, rootRef.current.matrixWorld, chunks, meshCount);
    const depthPrepassActive = depthEnabled && waterContributes
      && useLoadingStore.getState().shaderStatus !== 'compiling'
      && (useSceneStore.getState().currentScene !== 'PLANET_SELECT' || useEntryUiStore.getState().previewReady)
      && (shouldRenderDepthPrepass?.() ?? true);
    if (depthEnabled && !waterContributes) recordCpuCounter('Water depth offscreen skips', 1);

    if (depthPrepassActive && renderTarget && depthScene) {
      syncDepthTransform();
      recordCpuCounter('Water depth candidates', depthScene.updateCandidates(camera));
      camera.updateWorldMatrix(true, false);
      const depthGeometries = terrainChunks ?? geometry.snowyPlanetGeometry;
      if (depthCache.matches(camera, depthScene.root.matrix, depthGeometries)) {
        recordCpuCounter('Water depth reused', 1);
      } else {
        const success = runtime.run(() => {
          const originalLayerMask = camera.layers.mask;
          const originalShadowEnabled = gl.shadowMap.enabled;
          const originalShadowAutoUpdate = gl.shadowMap.autoUpdate;
          const oldTarget = gl.getRenderTarget();
          const oldMrt = renderer.getMRT();
          try {
            camera.layers.set(0);
            // 수심에 필요한 지형만 렌더링
            gl.shadowMap.enabled = false;
            gl.shadowMap.autoUpdate = false;
            gl.setRenderTarget(renderTarget);
            renderer.setMRT(null);
            gl.clear(true, true, true);
            gl.render(depthScene.scene, camera);
          } finally {
            gl.setRenderTarget(oldTarget);
            renderer.setMRT(oldMrt);
            camera.layers.mask = originalLayerMask;
            gl.shadowMap.enabled = originalShadowEnabled;
            gl.shadowMap.autoUpdate = originalShadowAutoUpdate;
          }
        }, '물 깊이 패스');
        if (success) depthCache.remember(camera, depthScene.root.matrix, depthGeometries);
        else depthCache.invalidate();
      }
    }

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
          renderOrder={renderOrder}
        />
      ))}
    </group>
  );
}

export default function WaterRenderer(props: WaterRendererProps) {
  return <Water {...props} />;
}
