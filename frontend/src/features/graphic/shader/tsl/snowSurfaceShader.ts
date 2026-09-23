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
  carveDepth?: number;
  impactHeightAttribute?: boolean;
}

export const MAX_IMPACT_CLUSTERS = 128;

export function createSnowSurfaceShader(params: SnowSurfaceShaderParams = {}) {
  const snowable = attribute('aSnowable', 'float');
  const maxHeight = uniform(params.maxSnowHeight ?? snowShellSettings.maxSnowHeight);
  const carve = uniform(params.carveDepth ?? snowShellSettings.carveDepth);
  const trailDepth = createSnowTrailDepthNode();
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
  const impactHillCountNode = uniform(0, 'uint');
  const impactHillCenterRadiusValues = new Float32Array(MAX_IMPACT_CLUSTERS * 4);
  const impactHillParamsValues = new Float32Array(MAX_IMPACT_CLUSTERS * 4);
  const impactHillCenterRadiusNode = buffer(
    impactHillCenterRadiusValues,
    'vec4',
    MAX_IMPACT_CLUSTERS,
  ).setName('SnowImpactCenterRadius');
  const impactHillParamsNode = buffer(
    impactHillParamsValues,
    'vec4',
    MAX_IMPACT_CLUSTERS,
  ).setName('SnowImpactParams');
  const impactDataNode = Fn(() => {
    const worldPosition = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
    const impactData = vec3(0).toVar();

    Loop(MAX_IMPACT_CLUSTERS, ({ i }) => {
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
        const rotation = hillParams.w;
        const cosRotation = rotation.cos();
        const sinRotation = rotation.sin();
        const localX = tangentOffset.dot(tangent);
        const localY = tangentOffset.dot(side);
        const ellipseX = localX.mul(cosRotation).add(localY.mul(sinRotation));
        const ellipseY = localY.mul(cosRotation).sub(localX.mul(sinRotation));
        const angle = ellipseX.atan(ellipseY);
        const noisePhase = rotation.mul(1.7);
        const radialNoise = angle.mul(3).add(noisePhase).sin().mul(0.11)
          .add(angle.mul(7).sub(noisePhase.mul(1.7)).sin().mul(0.05))
          .add(1);
        const normalizedX = ellipseX.div(centerRadius.w.mul(radialNoise).max(0.001));
        const normalizedY = ellipseY.div(hillParams.z.mul(radialNoise).max(0.001));
        const normalizedDistance = normalizedX.mul(normalizedX)
          .add(normalizedY.mul(normalizedY))
          .sqrt();
        const profile = normalizedDistance.smoothstep(0, 1).oneMinus();
        impactData.x.addAssign(profile.mul(hillParams.x));
        impactData.y.assign(impactData.y.max(profile));
      });
    });

    return impactData;
  })();
  const impactDataVarying = impactDataNode.toVarying('vSnowImpactData');
  const effectiveSnowableNode = snowable.max(impactDataVarying.y);
  const snowEdgeAmountNode = effectiveSnowableNode
    .smoothstep(0.05, 0.55)
    .oneMinus()
    .mul(step(0.05, effectiveSnowableNode))
    .mul(0.45);
  const trailEdgeAmountNode = trailAmountVarying
    .smoothstep(0.58, 0.92)
    .oneMinus()
    .mul(step(0.58, trailAmountVarying))
    .mul(0.45);
  const surfaceColorNode = mix(
    texturedSnowColorNode,
    color(new Color('#bfd8e3')),
    snowEdgeAmountNode.max(trailEdgeAmountNode),
  );

  const positionNode = Fn(() => {
    const sphereUp = positionLocal.normalize();
    const trailAmount = trailDepth;
    const effectiveSnowable = snowable.max(impactDataVarying.y);
    const height = effectiveSnowable.mul(
      trailAmount.mul(maxHeight).sub(trailAmount.oneMinus().mul(carve)),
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
