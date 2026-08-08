import { Color, type ColorRepresentation } from 'three';
import {
  attribute,
  color,
  Fn,
  modelWorldMatrix,
  positionLocal,
  step,
  uniform,
  vec4,
} from 'three/tsl';
import { SnowDepthField } from '@/features/planet/snow/snowDepthField';
import { snowShellSettings } from '@/features/planet/snow/constants';
import { snowGlobePalette } from '@/features/graphic/visualPalette';

interface SnowSurfaceShaderParams {
  snowColor?: ColorRepresentation;
  maxSnowHeight?: number;
  carveDepth?: number;
}

export function createSnowSurfaceShader(params: SnowSurfaceShaderParams = {}) {
  const snowable = attribute('aSnowable', 'float');
  const snowCamVP = uniform(SnowDepthField.snowCamVPUniform.value);
  const maxHeight = uniform(params.maxSnowHeight ?? snowShellSettings.maxSnowHeight);
  const carve = uniform(params.carveDepth ?? 1);
  const colorNode = color(new Color(params.snowColor ?? snowGlobePalette.snow));

  const positionNode = Fn(() => {
    const sphereUp = positionLocal.normalize();
    const worldPosition = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
    const snowClip = snowCamVP.mul(vec4(worldPosition, 1));
    const snowUv = snowClip.xy.div(snowClip.w).mul(0.5).add(0.5);
    const inside = step(0, snowUv.x)
      .mul(step(snowUv.x, 1))
      .mul(step(0, snowUv.y))
      .mul(step(snowUv.y, 1));
    const sampledDepth = SnowDepthField.snowDepthNode.sample(snowUv).r;
    const trailAmount = inside.mix(1, sampledDepth).clamp(0, 1);
    const height = snowable.mul(
      trailAmount.mul(maxHeight).sub(trailAmount.oneMinus().mul(carve)),
    );
    return positionLocal.add(sphereUp.mul(height));
  })();

  return {
    positionNode,
    maskNode: snowable.greaterThanEqual(0.05),
    colorNode,
  };
}
