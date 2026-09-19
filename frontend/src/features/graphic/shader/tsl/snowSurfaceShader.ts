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
  positionLocal,
  step,
  texture,
  triplanarTexture,
  uint,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import { SnowDepthField } from '@/features/planet/snow/depth/SnowDepthField';
import { snowShellSettings } from '@/features/planet/snow/config/constants';
import { snowGlobePalette } from '@/features/graphic/visualPalette';

interface SnowSurfaceShaderParams {
  snowColor?: ColorRepresentation;
  snowTexture?: Texture;
  snowTextureScale?: number;
  maxSnowHeight?: number;
  carveDepth?: number;
}

export const MAX_IMPACT_HILLS = 128;

export function createSnowSurfaceShader(params: SnowSurfaceShaderParams = {}) {
  const snowable = attribute('aSnowable', 'float');
  const snowCamVP = uniform(SnowDepthField.snowCamVPUniform.value);
  const maxHeight = uniform(params.maxSnowHeight ?? snowShellSettings.maxSnowHeight);
  const carve = uniform(params.carveDepth ?? 1);
  const colorNode = color(new Color(params.snowColor ?? snowGlobePalette.snow));
  const trailAmountNode = Fn(() => {
    const worldPosition = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
    const snowClip = snowCamVP.mul(vec4(worldPosition, 1));
    const snowUv = snowClip.xy.div(snowClip.w).mul(0.5).add(0.5);
    const inside = step(0, snowUv.x)
      .mul(step(snowUv.x, 1))
      .mul(step(0, snowUv.y))
      .mul(step(snowUv.y, 1));
    const sampledDepth = SnowDepthField.snowDepthNode.sample(snowUv).r;
    return inside.mix(1, sampledDepth).clamp(0, 1);
  })();
  const trailAmountVarying = trailAmountNode.toVarying('vSnowTrailAmount');
  const snowTextureColorNode = params.snowTexture
    ? triplanarTexture(
      texture(params.snowTexture),
      null,
      null,
      float(params.snowTextureScale ?? 0.035),
    ).rgb
    : null;
  const texturedSnowColorNode = snowTextureColorNode
    ? colorNode.mul(
      snowTextureColorNode
        .sub(vec3(0.82, 0.83, 0.85))
        .mul(0.65)
        .add(1),
    )
    : colorNode;
  const snowEdgeAmountNode = snowable
    .smoothstep(0.05, 0.55)
    .oneMinus()
    .mul(step(0.05, snowable))
    .mul(0.45);
  const trailEdgeAmountNode = trailAmountVarying
    .smoothstep(0.58, 0.92)
    .oneMinus()
    .mul(step(0.58, trailAmountVarying))
    .mul(0.45);
  const snowEdgeColorNode = mix(
    texturedSnowColorNode,
    color(new Color('#bfd8e3')),
    snowEdgeAmountNode.max(trailEdgeAmountNode),
  );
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
    snowEdgeColorNode,
    impactColorNode,
    impactDataVarying.y.mul(0.78).clamp(0, 0.78),
  );

  const positionNode = Fn(() => {
    const sphereUp = positionLocal.normalize();
    const effectiveSnowable = snowable.max(impactDataVarying.y);
    const height = effectiveSnowable.mul(
      trailAmountNode.mul(maxHeight).sub(trailAmountNode.oneMinus().mul(carve)),
    ).add(impactDataVarying.x.mul(trailAmountNode));
    return positionLocal.add(sphereUp.mul(height));
  })();

  return {
    positionNode,
    maskNode: snowable.greaterThanEqual(0.05)
      .or(impactDataVarying.y.greaterThan(0)),
    colorNode: surfaceColorNode,
    snowColorNode: colorNode,
    impactHillCountNode,
    impactHillCenterRadiusValues,
    impactHillParamsValues,
  };
}
