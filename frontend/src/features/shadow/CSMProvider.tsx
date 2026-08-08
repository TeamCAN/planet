import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { BasicShadowFilter } from 'three/tsl';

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
    light.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    light.shadow.bias = shadowBias;
    light.shadow.normalBias = shadowNormalBias;

    const csm = new CSMShadowNode(light, { cascades, maxFar, mode });
    csm.fade = fade;
    (light.shadow as unknown as DirectionalShadowWithNode).shadowNode = csm;

    scene.add(light.target);
    scene.add(light);
    lightRef.current = light;
    csmRef.current = csm;

    return () => {
      (light.shadow as unknown as DirectionalShadowWithNode).shadowNode = null;
      csm.dispose();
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
  ]);

  useFrame(({ camera }) => {
    const light = lightRef.current;
    const csm = csmRef.current;
    const perspectiveCamera = camera as THREE.PerspectiveCamera;
    if (!light || !csm || !perspectiveCamera.isPerspectiveCamera) return;

    if (csm.camera !== perspectiveCamera) {
      csm.camera = perspectiveCamera;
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

    const lightState = getLightState?.();
    if (lightState) {
      light.position.set(lightState.position.x, lightState.position.y, lightState.position.z);
      light.target.position.set(lightState.target.x, lightState.target.y, lightState.target.z);
      light.target.updateMatrixWorld();
      if (lightState.color !== undefined) light.color.set(lightState.color);
      if (lightState.intensity !== undefined) light.intensity = lightState.intensity;
    }

    csm.lights.forEach((cascadeLight, index) => {
      if (configuredLightsRef.current.has(cascadeLight)) return;
      const size = cascadeShadowMapSizes[index] ?? shadowMapSize;
      if (cascadeLight.shadow) {
        const cascadeShadow = cascadeLight.shadow as CascadeShadowWithFilter;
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
