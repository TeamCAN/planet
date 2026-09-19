import { useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { useGraphicsRuntime } from '@/features/graphic/settings/GraphicsRuntimeContext';
import { NEAR_SHADOW_ONLY_LAYER } from './shadowLayers';
import { VEGETATION_RENDER_LAYER, WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';
import { GraphicsCSMShadowNode } from './GraphicsCSMShadowNode';

type Props = {
  shadowsActive?: boolean;
  lightDirection?: [number, number, number];
  lightIntensity?: number;
  lightColor?: THREE.ColorRepresentation;
  getLightState?: () => {
    position: THREE.Vector3Like;
    target: THREE.Vector3Like;
    color?: THREE.ColorRepresentation;
    intensity?: number;
    shadowIntensity?: number;
  };
};

const DEFAULT_LIGHT_DIRECTION: [number, number, number] = [-1, -2, -0.8];
const FALLBACK_LIGHT_DISTANCE = 1000;
const fallbackLightDirection = new THREE.Vector3();
const fallbackShadowCenter = new THREE.Vector3();

export function CSMProvider({
  shadowsActive = true,
  lightDirection = DEFAULT_LIGHT_DIRECTION,
  lightIntensity = 1.2,
  lightColor = '#ffffff',
  getLightState,
}: Props) {
  const scene = useThree((state) => state.scene);
  const runtime = useGraphicsRuntime();
  const settings = runtime.effective.values.shadows;
  const supportsCsm = runtime.effective.backend === 'webgpu';
  const lightRef = useRef<THREE.DirectionalLight | null>(null);
  const csmRef = useRef<GraphicsCSMShadowNode | null>(null);
  const cameraProjectionKeyRef = useRef('');
  const shadowElapsedRef = useRef(0);

  useLayoutEffect(() => {
    const light = new THREE.DirectionalLight(lightColor, lightIntensity);
    let csm: GraphicsCSMShadowNode | null = null;
    runtime.run(() => {
      light.position.set(...lightDirection).normalize().multiplyScalar(-1000);
      light.castShadow = settings.enabled;
      light.shadow.mapSize.set(settings.mapSizes[0], settings.mapSizes[0]);
      light.shadow.bias = -0.0001;
      light.shadow.normalBias = 0.01;
      if (settings.enabled && supportsCsm) {
        csm = new GraphicsCSMShadowNode(light, settings);
        (light.shadow as unknown as { shadowNode: GraphicsCSMShadowNode }).shadowNode = csm;
      } else if (settings.enabled) {
        for (const layer of [VEGETATION_RENDER_LAYER, WATER_DEPTH_EXCLUDED_LAYER, NEAR_SHADOW_ONLY_LAYER]) {
          light.shadow.camera.layers.enable(layer);
        }
        const camera = light.shadow.camera;
        camera.left = -settings.maxDistance;
        camera.right = settings.maxDistance;
        camera.top = settings.maxDistance;
        camera.bottom = -settings.maxDistance;
        camera.near = 1;
        camera.far = FALLBACK_LIGHT_DISTANCE * 2;
        camera.updateProjectionMatrix();
      }
      scene.add(light.target, light);
      lightRef.current = light;
      csmRef.current = csm;
      cameraProjectionKeyRef.current = '';
    });
    return () => {
      csm?.dispose();
      light.dispose();
      light.shadow.dispose();
      scene.remove(light.target, light);
      lightRef.current = null;
      csmRef.current = null;
    };
  }, [settings, supportsCsm, runtime, scene, lightDirection, lightColor, lightIntensity]);

  useLayoutEffect(() => {
    const light = lightRef.current;
    if (!light) return;
    // 그림자 shader 변형은 유지하고 로비에서는 shadow map 갱신만 중지
    light.castShadow = settings.enabled;
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = shadowsActive;
    shadowElapsedRef.current = 0;
    csmRef.current?.setShadowUpdatesActive(shadowsActive);
  }, [settings, shadowsActive, runtime]);

  useFrame(({ camera }, delta) => {
    runtime.run(() => {
      const light = lightRef.current;
      if (!light) return;
      // WebGPU는 renderer 대신 개별 shadow의 갱신 플래그 참조
      shadowElapsedRef.current = shadowsActive ? shadowElapsedRef.current + Math.min(delta, 0.1) : 0;
      const updateShadows = shadowsActive && shadowElapsedRef.current >= 1 / 60;
      if (updateShadows) shadowElapsedRef.current %= 1 / 60;
      light.shadow.autoUpdate = false;
      light.shadow.needsUpdate = updateShadows;
      csmRef.current?.lights.forEach((cascadeLight) => {
        if (!cascadeLight.shadow) return;
        cascadeLight.shadow.autoUpdate = false;
        cascadeLight.shadow.needsUpdate = updateShadows;
      });
      const state = getLightState?.();
      if (state) {
        light.position.copy(state.position);
        light.target.position.copy(state.target);
        light.target.updateMatrixWorld();
        if (state.color !== undefined) light.color.set(state.color);
        if (state.intensity !== undefined) light.intensity = state.intensity;
        const shadowIntensity = state.shadowIntensity ?? 1;
        light.shadow.intensity = shadowIntensity;
        csmRef.current?.lights.forEach((cascadeLight) => {
          if (cascadeLight.shadow) cascadeLight.shadow.intensity = shadowIntensity;
        });
      }
      const csm = csmRef.current;
      if (!csm) {
        if (!settings.enabled) return;
        fallbackLightDirection.subVectors(light.position, light.target.position).normalize();
        camera.getWorldPosition(fallbackShadowCenter);
        light.target.position.copy(fallbackShadowCenter);
        light.position.copy(fallbackShadowCenter).addScaledVector(fallbackLightDirection, FALLBACK_LIGHT_DISTANCE);
        light.target.updateMatrixWorld();
        light.updateMatrixWorld();
        return;
      }
      // 첫 shader setup 이전에는 CSM camera를 직접 설정하지 않음
      if (!csm.mainFrustum || !(camera as THREE.PerspectiveCamera).isPerspectiveCamera) return;
      const perspectiveCamera = camera as THREE.PerspectiveCamera;
      const key = [camera.uuid, perspectiveCamera.near, perspectiveCamera.far,
        perspectiveCamera.fov, perspectiveCamera.aspect].join(':');
      if (cameraProjectionKeyRef.current !== key) {
        csm.camera = camera;
        csm.updateFrustums();
        cameraProjectionKeyRef.current = key;
      }
    });
  });
  return null;
}
