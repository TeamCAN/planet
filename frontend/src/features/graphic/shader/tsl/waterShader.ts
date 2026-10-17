import { Color, DepthTexture, Vector2, Vector3 } from 'three';
import type Node from 'three/src/nodes/core/Node.js';
import {
  cameraProjectionMatrixInverse,
  cameraWorldMatrix,
  cubeTexture,
  floor,
  fract,
  fwidth,
  Fn,
  getViewPosition,
  mix,
  modelWorldMatrix,
  positionLocal,
  screenUV,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { snowGlobePalette } from '@/features/graphic/visualPalette';
import { valueNoise3D } from './proceduralNoise';
import { planetBounceUniforms } from '@/features/graphic/planetBounceTexture';

export function createWaterShader(depthTexture: DepthTexture, depthEnabled = true, terrainMapFallback = false) {
  const uniforms = {
    uTime: uniform(0),
    uColor: uniform(new Color(snowGlobePalette.water)),
    uDeepColor: uniform(new Color(snowGlobePalette.deepWater)),
    uFoamColor: uniform(new Color(snowGlobePalette.foam)),
    uDepthColorDistance: uniform(2),
    uDepthColorExponent: uniform(1),
    uWaveSpeed: uniform(0.6),
    uWaveStrength: uniform(0.2),
    tDepth: texture(depthTexture),
    uDepthEnabled: uniform(0),
    uResolution: uniform(new Vector2()),
    uFoamThickness: uniform(0.01),
    uFoamReach: uniform(0.8),
    uPlanetCenter: uniform(new Vector3()),
    uEffectScale: uniform(1),
  };

  const positionNode = positionLocal;

  if (!depthEnabled && !terrainMapFallback) return { uniforms, positionNode, colorNode: uniforms.uColor };

  const colorNode = Fn(() => {
    const worldPosition = modelWorldMatrix.mul(vec4(positionNode, 1)).xyz;
    const waterOffset = worldPosition.sub(uniforms.uPlanetCenter);
    const waterRadius = waterOffset.length();
    const terrainDepth = terrainMapFallback
      ? waterRadius.sub(
        uniform(planetBounceUniforms.uSurfaceMinRadius.value)
          .onFrameUpdate(() => planetBounceUniforms.uSurfaceMinRadius.value)
          .add(cubeTexture(planetBounceUniforms.uPlanetBounceMap.value).sample(
            vec3(waterOffset.x.negate(), waterOffset.y, waterOffset.z).normalize(),
          ).a.mul(uniform(planetBounceUniforms.uSurfaceRadiusRange.value)
            .onFrameUpdate(() => planetBounceUniforms.uSurfaceRadiusRange.value))),
      ).max(0)
      : uniform(0);
    const texelSize = vec2(1).div(uniforms.uResolution.max(1));
    const halfTexel = texelSize.mul(0.5);
    const maxUv = vec2(1).sub(halfTexel);
    const pixelPosition = screenUV.mul(uniforms.uResolution).sub(0.5);
    const depthBlend = fract(pixelPosition);
    const baseUv = floor(pixelPosition).add(0.5).mul(texelSize).clamp(halfTexel, maxUv);
    const nextUv = baseUv.add(texelSize).min(maxUv);
    const depth00 = uniforms.tDepth.sample(baseUv).r;
    const depth10 = uniforms.tDepth.sample(vec2(nextUv.x, baseUv.y)).r;
    const depth01 = uniforms.tDepth.sample(vec2(baseUv.x, nextUv.y)).r;
    const depth11 = uniforms.tDepth.sample(nextUv).r;
    // 비선형 깊이값 대신 각 텍셀의 수심을 복원해 보간
    const submergedDepth = (uv: Node, rawDepth: Node) => {
      const sceneViewPosition = getViewPosition(uv, rawDepth, cameraProjectionMatrixInverse);
      const sceneWorldPosition = cameraWorldMatrix.mul(vec4(sceneViewPosition, 1)).xyz;
      const sceneRadius = sceneWorldPosition.sub(uniforms.uPlanetCenter).length();
      const radialDepth = waterRadius.sub(sceneRadius).div(uniforms.uEffectScale);
      return radialDepth.greaterThan(0.0001)
        .and(rawDepth.lessThan(0.999999))
        .select(radialDepth.max(0), 0);
    };
    const screenDepth = mix(
      mix(
        submergedDepth(baseUv, depth00),
        submergedDepth(vec2(nextUv.x, baseUv.y), depth10),
        depthBlend.x,
      ),
      mix(
        submergedDepth(vec2(baseUv.x, nextUv.y), depth01),
        submergedDepth(nextUv, depth11),
        depthBlend.x,
      ),
      depthBlend.y,
    );
    const depthDifference = !depthEnabled ? terrainDepth
      : terrainMapFallback ? mix(terrainDepth, screenDepth, uniforms.uDepthEnabled)
        : screenDepth.mul(uniforms.uDepthEnabled);

    const foamPosition = waterOffset.normalize().mul(waterRadius.div(uniforms.uEffectScale));
    const coastlineNoise = valueNoise3D(foamPosition.mul(0.075));
    const detailNoise = valueNoise3D(foamPosition.mul(0.42).add(vec3(19.7, 7.1, 31.3)));
    const shoreWarpWeight = smoothstep(0, 0.75, depthDifference);
    const warpedDepth = depthDifference.add(
      coastlineNoise.sub(0.5).mul(0.9).mul(shoreWarpWeight),
    );
    const flowPhase = fract(warpedDepth.add(uniforms.uTime.mul(0.05)).div(0.35));
    const crestDistance = flowPhase.sub(0.5).abs().mul(0.35);
    const antialiasWidth = fwidth(warpedDepth).max(0.012);
    const fragmentEnvelope = smoothstep(
      0.5,
      0.67,
      detailNoise.mul(0.9).add(coastlineNoise.mul(0.1)),
    );
    const tipTaper = fragmentEnvelope.pow(1.6);
    const variableThickness = uniforms.uFoamThickness.mul(mix(0.04, 1.15, tipTaper));
    const foamBand = smoothstep(
      variableThickness,
      variableThickness.add(antialiasWidth),
      crestDistance,
    ).oneMinus();
    const foam = foamBand
      .mul(smoothstep(0.12, 0.28, tipTaper))
      .mul(smoothstep(uniforms.uFoamReach.mul(0.72), uniforms.uFoamReach, depthDifference).oneMinus())
      .mul(smoothstep(0.002, 0.035, depthDifference))
      .mul(terrainMapFallback ? 1 : uniforms.uDepthEnabled);
    const depthColorFactor = smoothstep(
      0,
      uniforms.uDepthColorDistance,
      depthDifference,
    ).pow(uniforms.uDepthColorExponent);
    const waterColor = mix(uniforms.uColor, uniforms.uDeepColor, depthColorFactor);
    return mix(waterColor, uniforms.uFoamColor, foam);
  })();

  return { uniforms, positionNode, colorNode };
}
