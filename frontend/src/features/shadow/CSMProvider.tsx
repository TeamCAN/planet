import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { BasicShadowFilter } from 'three/tsl';
import { getRendererBackendName } from '@/features/graphic/renderer/rendererCapabilities';
import { NEAR_SHADOW_ONLY_LAYER } from './shadowLayers';
import {
  VEGETATION_RENDER_LAYER,
  WATER_DEPTH_EXCLUDED_LAYER,
} from '@/features/planet/renderLayers';

type Props = {
  lightDirection?: [number, number, number];
  lightIntensity?: number;
  lightColor?: THREE.ColorRepresentation;
  cascades?: number;
  shadowMapSize?: number;
  cascadeShadowMapSizes?: number[];
  maxFar?: number;
  shadowBias?: number;
  shadowNormalBias?: number;
  mode?: 'uniform' | 'logarithmic' | 'practical';
  fade?: boolean;
  getLightState?: () => {
    position: THREE.Vector3Like;
    target: THREE.Vector3Like;
    color?: THREE.ColorRepresentation;
    intensity?: number;
  };
};

const DEFAULT_CASCADE_SHADOW_MAP_SIZES = [4096, 2048, 2048];
const FALLBACK_SHADOW_HALF_SIZE = 110;
const FALLBACK_LIGHT_DISTANCE = 1000;
const fallbackLightDirection = new THREE.Vector3();
const fallbackShadowCenter = new THREE.Vector3();

type DirectionalShadowWithNode = { shadowNode: CSMShadowNode | null };
type CascadeShadowWithFilter = THREE.LightShadow & {
  filterNode?: typeof BasicShadowFilter;
};

export function CSMProvider({
  lightDirection = [-1, -2, -0.8],
  lightIntensity = 1.2,
  lightColor = '#ffffff',
  cascades = 3,
  shadowMapSize = 4096,
  cascadeShadowMapSizes = DEFAULT_CASCADE_SHADOW_MAP_SIZES,
  maxFar = 150,
  shadowBias = -0.00005,
  shadowNormalBias = 0.03,
  mode = 'practical',
  fade = false,
  getLightState,
}: Props) {
  const scene = useThree((state) => state.scene);
  const renderer = useThree((state) => state.gl);
  const supportsCsm = getRendererBackendName(
    renderer as unknown as THREE.WebGPURenderer,
  ) === 'webgpu';
  const lightRef = useRef<THREE.DirectionalLight | null>(null);
  const csmRef = useRef<CSMShadowNode | null>(null);
  const configuredLightsRef = useRef(new WeakSet<object>());
  const cameraProjectionKeyRef = useRef('');

  useEffect(() => {
    const direction = new THREE.Vector3(...lightDirection).normalize();
    const light = new THREE.DirectionalLight(lightColor, lightIntensity);
    light.castShadow = true;
    light.position.copy(direction).multiplyScalar(-1000);
    light.target.position.set(0, 0, 0);
    light.shadow.mapSize.set(
      shadowMapSize,
      shadowMapSize,
    );
    light.shadow.bias = shadowBias;
    light.shadow.normalBias = shadowNormalBias;
    if (!supportsCsm) {
      light.shadow.camera.layers.enable(VEGETATION_RENDER_LAYER);
      light.shadow.camera.layers.enable(WATER_DEPTH_EXCLUDED_LAYER);
      light.shadow.camera.layers.enable(NEAR_SHADOW_ONLY_LAYER);
      const shadowCamera = light.shadow.camera as THREE.OrthographicCamera;
      shadowCamera.left = -FALLBACK_SHADOW_HALF_SIZE;
      shadowCamera.right = FALLBACK_SHADOW_HALF_SIZE;
      shadowCamera.top = FALLBACK_SHADOW_HALF_SIZE;
      shadowCamera.bottom = -FALLBACK_SHADOW_HALF_SIZE;
      shadowCamera.near = 1;
      shadowCamera.far = FALLBACK_LIGHT_DISTANCE * 2;
      shadowCamera.updateProjectionMatrix();
    }

    scene.add(light.target);
    scene.add(light);
    lightRef.current = light;

    let csm: CSMShadowNode | null = null;
    if (supportsCsm) {
      csm = new CSMShadowNode(light, { cascades, maxFar, mode });
      csm.fade = fade;
      (light.shadow as unknown as DirectionalShadowWithNode).shadowNode = csm;
      csmRef.current = csm;
    }

    return () => {
      (light.shadow as unknown as DirectionalShadowWithNode).shadowNode = null;
      csm?.dispose();
      scene.remove(light.target);
      scene.remove(light);
      light.shadow.dispose();
      lightRef.current = null;
      csmRef.current = null;
      configuredLightsRef.current = new WeakSet();
    };
  }, [
    cascades,
    fade,
    lightColor,
    lightDirection,
    lightIntensity,
    maxFar,
    mode,
    scene,
    shadowBias,
    shadowMapSize,
    shadowNormalBias,
    supportsCsm,
  ]);

  useFrame(({ camera }) => {
    const light = lightRef.current;
    const csm = csmRef.current;
    const perspectiveCamera = camera as THREE.PerspectiveCamera;
    if (!light || !perspectiveCamera.isPerspectiveCamera) return;

    const lightState = getLightState?.();
    if (lightState) {
      light.position.set(lightState.position.x, lightState.position.y, lightState.position.z);
      light.target.position.set(lightState.target.x, lightState.target.y, lightState.target.z);
      light.target.updateMatrixWorld();
      if (lightState.color !== undefined) light.color.set(lightState.color);
      if (lightState.intensity !== undefined) light.intensity = lightState.intensity;
    }

    if (!csm) {
      fallbackLightDirection.subVectors(light.position, light.target.position).normalize();
      camera.getWorldPosition(fallbackShadowCenter);
      light.target.position.copy(fallbackShadowCenter);
      light.position.copy(fallbackShadowCenter).addScaledVector(
        fallbackLightDirection,
        FALLBACK_LIGHT_DISTANCE,
      );
      light.target.updateMatrixWorld();
      light.updateMatrixWorld();
      return;
    }

    // CSMShadowNode creates mainFrustum and cascade lights inside its internal
    // setup(builder). Setting camera before that setup makes Three skip _init
    // and leaves mainFrustum null. Wait for the first material build instead.
    if (csm.camera === null || csm.mainFrustum === null) return;
    if (csm.camera !== perspectiveCamera) {
      csm.camera = perspectiveCamera;
      cameraProjectionKeyRef.current = '';
    }

    const projectionKey = [
      perspectiveCamera.near,
      Math.min(perspectiveCamera.far, maxFar),
      perspectiveCamera.fov,
      perspectiveCamera.aspect,
    ].join(':');
    if (cameraProjectionKeyRef.current !== projectionKey) {
      cameraProjectionKeyRef.current = projectionKey;
      csm.updateFrustums();
    }

    csm.lights.forEach((cascadeLight, index) => {
      if (configuredLightsRef.current.has(cascadeLight)) return;
      const size = cascadeShadowMapSizes[index] ?? shadowMapSize;
      if (cascadeLight.shadow) {
        const cascadeShadow = cascadeLight.shadow as CascadeShadowWithFilter;
        cascadeShadow.camera.layers.enable(WATER_DEPTH_EXCLUDED_LAYER);
        if (index <= 1) {
          cascadeShadow.camera.layers.enable(VEGETATION_RENDER_LAYER);
          cascadeShadow.camera.layers.enable(NEAR_SHADOW_ONLY_LAYER);
        } else {
          cascadeShadow.camera.layers.disable(VEGETATION_RENDER_LAYER);
          cascadeShadow.camera.layers.disable(NEAR_SHADOW_ONLY_LAYER);
        }
        cascadeShadow.mapSize.set(size, size);
        cascadeShadow.bias = shadowBias;
        cascadeShadow.normalBias = shadowNormalBias;
        if (index > 0) cascadeShadow.filterNode = BasicShadowFilter;
      }
      configuredLightsRef.current.add(cascadeLight);
    });
  });

  return null;
}
