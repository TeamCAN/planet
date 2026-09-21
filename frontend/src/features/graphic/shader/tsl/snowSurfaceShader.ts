import { Color, type ColorRepresentation, type Texture } from 'three';
import {
  attribute,
  buffer,
  color,
  float,
  Fn,
  If,
  Loop,
  mix,
  modelWorldMatrix,
  normalFlat,
  normalViewGeometry,
  positionLocal,
  texture,
  triplanarTexture,
  uint,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import { createSnowTrailDepthNode } from './snowTrailDepth';
import { snowShellSettings } from '@/features/planet/snow/config/constants';
import { snowGlobePalette } from '@/features/graphic/visualPalette';

interface SnowSurfaceShaderParams {
  snowColor?: ColorRepresentation;
  snowTexture?: Texture;
  snowTextureScale?: number;
  maxSnowHeight?: number;
  packedSnowHeight?: number;
}

export const MAX_IMPACT_HILLS = 128;

export function createSnowSurfaceShader(params: SnowSurfaceShaderParams = {}) {
  const snowable = attribute('aSnowable', 'float');
  const maxHeight = uniform(params.maxSnowHeight ?? snowShellSettings.maxSnowHeight);
  const packedHeight = uniform(params.packedSnowHeight ?? snowShellSettings.packedSnowHeight);
  const trailDepth = createSnowTrailDepthNode();
  const colorNode = color(new Color(params.snowColor ?? snowGlobePalette.snow));
  const texturedSnowColorNode = params.snowTexture
    ? colorNode.mul(
      triplanarTexture(
        texture(params.snowTexture),
        null,
        null,
        float(params.snowTextureScale ?? 0.035),
      ).rgb,
    )
    : colorNode;
  const impactHillColorNode = color(new Color('#5aa8d8'));
  const impactHillCountNode = uniform(0, 'uint');
  // Keep an eagerly allocated backing store. UniformArrayNode allocates its typed
  // buffer lazily during shader setup; when WebGPU rebuilds materials after a
  // graphics preset change, its cached NodeUniformBuffer can otherwise retain the
  // pre-setup zero-length backing store and fail bind-group validation.
  const impactHillCenterRadiusValues = new Float32Array(MAX_IMPACT_HILLS * 4);
  const impactHillParamsValues = new Float32Array(MAX_IMPACT_HILLS * 4);
  const impactHillCenterRadiusNode = buffer(
    impactHillCenterRadiusValues,
    'vec4',
    MAX_IMPACT_HILLS,
  ).setName('SnowImpactCenterRadius');
  const impactHillParamsNode = buffer(
    impactHillParamsValues,
    'vec4',
    MAX_IMPACT_HILLS,
  ).setName('SnowImpactParams');

  const impactDataNode = Fn(() => {
    const worldPosition = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
    const impactData = vec3(0).toVar();

    Loop(MAX_IMPACT_HILLS, ({ i }) => {
      If(uint(i).lessThan(impactHillCountNode), () => {
        const centerRadius = impactHillCenterRadiusNode.element(i);
        const hillParams = impactHillParamsNode.element(i);
        const centerUp = centerRadius.xyz.normalize();
        const toVertex = worldPosition.sub(centerRadius.xyz);
        const tangentOffset = toVertex.sub(centerUp.mul(toVertex.dot(centerUp)));
        const reference = centerUp.y.abs().greaterThan(0.9)
          .select(vec3(1, 0, 0), vec3(0, 1, 0));
        const tangent = reference.cross(centerUp).normalize();
        const side = centerUp.cross(tangent).normalize();
        const angle = tangentOffset.dot(tangent).atan(tangentOffset.dot(side));
        const radialNoise = angle.mul(3).add(centerRadius.x.mul(0.017)).sin().mul(0.12)
          .add(angle.mul(7).add(centerRadius.z.mul(0.023)).sin().mul(0.06))
          .add(1);
        const distance = tangentOffset.length().div(radialNoise.max(0.001));
        const halfWidth = hillParams.z.mul(0.5).max(0.001);
        const bandDistance = distance.sub(centerRadius.w).abs().div(halfWidth);
        const profile = bandDistance.smoothstep(0.62, 1).oneMinus();
        impactData.x.addAssign(profile.mul(hillParams.x));
        impactData.y.assign(impactData.y.max(profile));
        impactData.z.assign(impactData.z.max(profile.mul(hillParams.y)));
      });
    });

    return impactData;
  })();
  const impactDataVarying = impactDataNode.toVarying('vSnowImpactData');
  const impactColorNode = mix(
    color(new Color('#ffffff')),
    impactHillColorNode,
    impactDataVarying.z.clamp(0, 1),
  );
  const surfaceColorNode = mix(
    texturedSnowColorNode,
    impactColorNode,
    impactDataVarying.y.mul(0.78).clamp(0, 0.78),
  );

  const positionNode = Fn(() => {
    const sphereUp = positionLocal.normalize();
    const trailAmount = trailDepth;
    const effectiveSnowable = snowable.max(impactDataVarying.y);
    const height = effectiveSnowable.mul(
      mix(packedHeight, maxHeight, trailAmount),
    ).add(impactDataVarying.x.mul(trailAmount));
    return positionLocal.add(sphereUp.mul(height));
  })();

  return {
    positionNode,
    // Derivatives include vertex displacement, so groove walls catch the light.
    normalNode: mix(normalViewGeometry, normalFlat,
      trailDepth.oneMinus().mul(0.8).toVarying()).normalize(),
    maskNode: snowable.greaterThanEqual(0.05)
      .or(impactDataVarying.y.greaterThan(0)),
    colorNode: surfaceColorNode,
    snowColorNode: colorNode,
    impactHillCountNode,
    impactHillCenterRadiusValues,
    impactHillParamsValues,
  };
}
