import { shaderMaterial } from "@react-three/drei"
import * as THREE from "three";
import rawShader from "@/features/graphic/shader/glsl/water.glsl?raw";
import { extend, type ThreeElement } from "@react-three/fiber";
import { forwardRef } from "react";
import { snowGlobePalette } from '@/features/graphic/visualPalette';

// Custom drei shaderMaterial defining default uniforms (color, wave motion,
// depth texture, foam) and reusing the same raw GLSL source for both stages
// via VERTEX_SHADER/FRAGMENT_SHADER defines.
const WaterMaterialImpl = shaderMaterial(
  {
    uTime: 0,
    uColor: new THREE.Color(snowGlobePalette.water),
    uDeepColor: new THREE.Color(snowGlobePalette.deepWater),
    uFoamColor: new THREE.Color(snowGlobePalette.foam),
    uDepthColorDistance: 8.0,
    uDepthColorExponent: 0.4,
    uWaveSpeed: 0.6,
    uWaveStrength: 0.2,
    tDepth: null,
    uDepthEnabled: 0,
    uResolution: new THREE.Vector2(0, 0),
    cameraNear: 0.1,
    cameraFar: 1000,
    uFoamThickness: 0.02,
    uProjectionMatrixInverse: new THREE.Matrix4(),
    uCameraMatrixWorld: new THREE.Matrix4(),
    uPlanetCenter: new THREE.Vector3(),
    uLightDirection: new THREE.Vector3(0, 1, 1).normalize(),
    uLightColor: new THREE.Color(0xffffff),
    uLightIntensity: 1,
  },
  '#define VERTEX_SHADER\n' + rawShader,
  '#define FRAGMENT_SHADER\n' + rawShader,
);

// Registers WaterMaterialImpl as a JSX intrinsic (<waterMaterialImpl />) usable in R3F.
extend({ WaterMaterialImpl });

// React wrapper exposing the extended water material as a component with ref forwarding.
export const WaterMaterial = forwardRef<THREE.ShaderMaterial, ThreeElement<typeof WaterMaterialImpl>>(
  (props, ref) => {
    // @ts-expect-error: JSX intrinsic for extended material
    return <waterMaterialImpl ref={ref} {...props} />;
  }
);
