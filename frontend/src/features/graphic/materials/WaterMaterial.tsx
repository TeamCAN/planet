import { forwardRef } from 'react';
import { DepthTexture } from 'three';
import { MeshLambertNodeMaterial } from 'three/webgpu';
import { extend, type ThreeElement } from '@react-three/fiber';
import { uniform } from 'three/tsl';
import { createWaterShader } from '@/features/graphic/shader/tsl/waterShader';

const fallbackDepth = new DepthTexture(1, 1);

export class WaterNodeMaterial extends MeshLambertNodeMaterial {
  readonly uniforms;

  constructor(depthTexture: DepthTexture = fallbackDepth, depthEnabled = true, terrainMapFallback = false, opacity = 0.98) {
    // 해안에서 거의 겹치는 지형과 물의 깊이 경쟁 방지
    super({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

    const shader = createWaterShader(depthTexture, depthEnabled, terrainMapFallback);
    this.uniforms = shader.uniforms;
    this.positionNode = shader.positionNode;
    this.colorNode = shader.colorNode;
    this.opacityNode = uniform(opacity);
  }
}

extend({ WaterNodeMaterial });

export const WaterMaterial = forwardRef<WaterNodeMaterial, ThreeElement<typeof WaterNodeMaterial>>(
  (props, ref) => {
    // @ts-expect-error R3F 확장 머티리얼 intrinsic
    return <waterNodeMaterial ref={ref} {...props} />;
  },
);
