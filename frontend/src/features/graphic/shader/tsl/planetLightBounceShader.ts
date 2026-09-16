import type Node from 'three/src/nodes/core/Node.js';
import {
  cubeTexture,
  dot,
  materialColor,
  mix,
  normalWorld,
  positionWorld,
  uniform,
  varying,
  vec3,
} from 'three/tsl';
import { planetBounceUniforms } from '@/features/graphic/planetBounceTexture';

export function createPlanetLightBounceNode(): Node {
  const planetCenter = uniform(planetBounceUniforms.uPlanetCenter.value);
  const surfaceMinRadius = uniform(planetBounceUniforms.uSurfaceMinRadius.value)
    .onFrameUpdate(() => planetBounceUniforms.uSurfaceMinRadius.value);
  const surfaceRadiusRange = uniform(planetBounceUniforms.uSurfaceRadiusRange.value)
    .onFrameUpdate(() => planetBounceUniforms.uSurfaceRadiusRange.value);
  const falloff = uniform(planetBounceUniforms.uBounceFalloff.value)
    .onFrameUpdate(() => planetBounceUniforms.uBounceFalloff.value);
  const maxAltitude = uniform(planetBounceUniforms.uBounceMaxAltitude.value)
    .onFrameUpdate(() => planetBounceUniforms.uBounceMaxAltitude.value);
  const strength = uniform(planetBounceUniforms.uBounceStrength.value)
    .onFrameUpdate(() => planetBounceUniforms.uBounceStrength.value);
  const wrap = uniform(planetBounceUniforms.uBounceWrap.value)
    .onFrameUpdate(() => planetBounceUniforms.uBounceWrap.value);
  const saturation = uniform(planetBounceUniforms.uBounceSaturation.value)
    .onFrameUpdate(() => planetBounceUniforms.uBounceSaturation.value);
  const sunDirection = uniform(planetBounceUniforms.uBounceSunDirection.value);
  const sunColor = uniform(planetBounceUniforms.uBounceSunColor.value);
  const sunIntensity = uniform(planetBounceUniforms.uBounceSunIntensity.value)
    .onFrameUpdate(() => planetBounceUniforms.uBounceSunIntensity.value);
  const skyColor = uniform(planetBounceUniforms.uBounceSkyColor.value);
  const skyIntensity = uniform(planetBounceUniforms.uBounceSkyIntensity.value)
    .onFrameUpdate(() => planetBounceUniforms.uBounceSkyIntensity.value);

  const planetOffset = positionWorld.sub(planetCenter);
  const planetDirection = planetOffset.normalize();
  // TSL 환경맵 샘플러의 X축 반전을 상쇄해 기존 BounceMap 좌표계 유지
  const bounceMapDirection = vec3(
    planetDirection.x.negate(),
    planetDirection.y,
    planetDirection.z,
  );
  const surfaceSample = cubeTexture(planetBounceUniforms.uPlanetBounceMap.value)
    .sample(bounceMapDirection);
  const surfaceRadius = surfaceMinRadius.add(surfaceSample.a.mul(surfaceRadiusRange));
  const altitude = planetOffset.length().sub(surfaceRadius).max(0);
  const distanceFactor = altitude.div(falloff.max(0.0001)).clamp(0, 1).oneMinus();
  const heightLimitFactor = altitude
    .smoothstep(maxAltitude.mul(0.5), maxAltitude.max(0.0001))
    .oneMinus();
  const luminance = dot(surfaceSample.rgb, vec3(0.2126, 0.7152, 0.0722));
  const bounceColor = mix(vec3(luminance), surfaceSample.rgb, saturation).max(0);
  const surfaceSunlight = dot(planetDirection, sunDirection).max(0);
  const irradiance = sunColor.mul(sunIntensity).mul(surfaceSunlight)
    .add(skyColor.mul(skyIntensity))
    .mul(0.31830988618);
  const vertexBounce = varying(
    bounceColor
      .mul(irradiance)
      .mul(distanceFactor)
      .mul(heightLimitFactor)
      .mul(strength),
    'vPlanetBounce',
  );
  // 화면 미분이 필요한 flat normal은 fragment 단계에서만 평가
  const facingCenter = dot(normalWorld, planetDirection.negate());
  const bounceFactor = facingCenter.add(wrap).div(wrap.add(1)).clamp(0, 1);
  const materialResponse = mix(vec3(1), materialColor, 0.65);
  return vertexBounce.mul(bounceFactor).mul(materialResponse);
}
