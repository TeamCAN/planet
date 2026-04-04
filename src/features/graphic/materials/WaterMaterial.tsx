import { shaderMaterial } from "@react-three/drei"
import * as THREE from "three";
import rawShader from "@/features/graphic/shader/glsl/water.glsl?raw";
import { extend, type ThreeElement } from "@react-three/fiber";
import { forwardRef } from "react";

const WaterMaterialImpl = shaderMaterial(
  {
    uTime: 0,
    uColor: new THREE.Color('#05C3DD'),
    uWaveSpeed: 0.6,
    uWaveStrength: 0.2,
  },
  '#define VERTEX_SHADER\n' + rawShader,
  '#define FRAGMENT_SHADER\n' + rawShader
);

extend({ WaterMaterialImpl });

export const WaterMaterial = forwardRef<THREE.ShaderMaterial, ThreeElement<typeof WaterMaterialImpl>>(
  (props, ref) => {
    // @ts-ignore
    return <waterMaterialImpl ref={ref} {...props} />;
  }
);