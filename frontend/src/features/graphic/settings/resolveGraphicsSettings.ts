import { cloneGraphics } from './snapshots';
import type { EffectiveGraphics, GraphicsEnvironment, GraphicsValues, ShadowMapSize } from './types';

export function resolveGraphicsSettings(requested: GraphicsValues, env: GraphicsEnvironment): EffectiveGraphics {
  const values = cloneGraphics(requested);
  const reasons: string[] = [];
  const maxTextureSize = env.maxTextureSize ?? 2048;
  if (env.maxTextureSize === null) reasons.push('texture 한도 확인 불가: 2048로 제한');
  values.shadows.mapSizes = values.shadows.mapSizes.map((size) => {
    const supported = [4096, 2048, 1024, 512].find((candidate) => candidate <= size && candidate <= maxTextureSize);
    return (supported ?? 512) as ShadowMapSize;
  }) as GraphicsValues['shadows']['mapSizes'];
  if (maxTextureSize < 512) {
    values.shadows.enabled = false;
    reasons.push('512 shadow map 미지원: 그림자 OFF');
  }
  if (values.shadows.mapSizes.some((size, index) => size !== requested.shadows.mapSizes[index])) {
    reasons.push('shadow map: 장치 texture 한도로 축소');
  }
  if (env.backend === 'webgl2') {
    values.shadows.cascades = 1;
    values.water.depthEnabled = false;
    reasons.push('WebGL2: 단일 그림자 / 물 depth OFF');
  }
  if (env.postprocessingDisabled) {
    values.postprocessing.enabled = false;
    reasons.push('URL postprocessing=false: 후처리 강제 OFF');
  }
  if (env.backend === 'webgpu' && !values.postprocessing.enabled) {
    reasons.push('WebGPU: 후처리 효과 OFF, transmission 호환 scene pass 유지');
  }
  if (env.scope === 'menu') reasons.push('메뉴: 해상도만 사용, 게임 효과는 게임 Canvas에서 적용');
  const deviceDpr = Number.isFinite(env.deviceDpr) ? env.deviceDpr : 1;
  const dpr = Math.min(Math.max(deviceDpr, 1), values.resolution.maxDpr) * values.resolution.renderScale;
  return resizeEffectiveGraphics({
    values, backend: env.backend, scope: env.scope, dpr, reasons,
    shadowRange: env.backend === 'webgpu' ? 'csmMaxFar' : 'fallbackHalfSize',
    waterSize: [1, 1],
  }, env.width, env.height, maxTextureSize);
}

/** Viewport changes resize targets without replacing shader/shadow settings. */
export function resizeEffectiveGraphics(base: EffectiveGraphics, viewportWidth: number, viewportHeight: number, maxTextureSize: number): EffectiveGraphics {
  const { values } = base;
  const reasons = [...base.reasons];
  const width = Math.max(1, Math.floor(viewportWidth * values.water.depthScale));
  const height = Math.max(1, Math.floor(viewportHeight * values.water.depthScale));
  const waterLimitScale = Math.min(1, maxTextureSize / Math.max(width, height));
  if (waterLimitScale < 1 && values.water.depthEnabled) reasons.push('물 depth target: 장치 texture 한도로 축소');
  return {
    ...base, reasons,
    waterSize: values.water.depthEnabled
      ? [Math.max(1, Math.floor(width * waterLimitScale)), Math.max(1, Math.floor(height * waterLimitScale))]
      : [1, 1],
  };
}
