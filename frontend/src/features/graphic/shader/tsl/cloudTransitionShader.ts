import * as THREE from 'three';
import {
  mix,
  smoothstep,
  time,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import {
  combineCloudNoise,
  calculateCloudBrightness,
  createCloudColor,
  sampleCloudFractalNoise,
  softenCloudDensity,
} from './cloudNoise';

export function createCloudTransitionShader() {
  const progress = uniform(0);
  const aspect = uniform(1);
  const shadowColor = uniform(new THREE.Color('#c5d1d7'));
  const lightColor = uniform(new THREE.Color('#fffdf8'));
  const centeredUv = uv().sub(0.5);
  const cloudUv = vec2(centeredUv.x.mul(aspect), centeredUv.y);
  const drift = vec2(time.mul(0.012), time.mul(0.004));

  const broad = sampleCloudFractalNoise(
    vec3(cloudUv.mul(2.15).add(drift), 4.7),
    { octaves: 4 },
  );
  const detail = sampleCloudFractalNoise(
    vec3(cloudUv.mul(6.4).add(drift.mul(1.7)), 11.3),
    { octaves: 3, lacunarity: 2.1 },
  );
  const density = combineCloudNoise(broad, 0.78, detail, 0.22);
  const broadB = sampleCloudFractalNoise(
    vec3(vec2(cloudUv.y, cloudUv.x.negate()).mul(2.45).sub(drift.mul(0.7)), 17.9),
    { octaves: 4 },
  );
  const detailB = sampleCloudFractalNoise(
    vec3(cloudUv.mul(7.1).sub(drift.mul(1.25)), 23.6),
    { octaves: 3, lacunarity: 2.15, diminish: 0.48 },
  );
  const densityB = combineCloudNoise(broadB, 0.76, detailB, 0.24);

  const cloudAlpha = softenCloudDensity(density, {
    body: [0.475, 0.575],
    edge: [0.42, 0.535],
    bodyOpacity: 0.88,
    edgeOpacity: 0.22,
  }).alpha;
  const cloudAlphaB = softenCloudDensity(densityB, {
    body: [0.455, 0.565],
    edge: [0.4, 0.515],
    bodyOpacity: 0.9,
    edgeOpacity: 0.21,
  }).alpha;

  const noiseOffsetA = broad.sub(0.5).mul(0.28).add(detail.sub(0.5).mul(0.08));
  const noiseOffsetB = broadB.sub(0.5).mul(0.3).add(detailB.sub(0.5).mul(0.07));
  const easedProgress = smoothstep(0.02, 0.92, progress);
  const horizontalStart = aspect.mul(0.65).add(0.55);
  const leftX = mix(horizontalStart.negate(), -0.08, easedProgress);
  const rightX = mix(horizontalStart, 0.08, easedProgress);
  const topY = mix(0.92, 0.04, easedProgress);
  const bottomY = mix(-0.92, -0.04, easedProgress);

  // 타원 마스크가 아니라 위치가 이동하는 네 개의 노이즈 구름 덩어리
  const leftDistance = vec2(
    cloudUv.x.sub(leftX).div(0.92),
    cloudUv.y.sub(0.16).div(0.48),
  ).length().add(noiseOffsetA.mul(0.72));
  const rightDistance = vec2(
    cloudUv.x.sub(rightX).div(0.88),
    cloudUv.y.add(0.12).div(0.52),
  ).length().add(noiseOffsetB.mul(0.7));
  const topDistance = vec2(
    cloudUv.x.add(0.18).div(0.82),
    cloudUv.y.sub(topY).div(0.56),
  ).length().add(noiseOffsetB.mul(0.76));
  const bottomDistance = vec2(
    cloudUv.x.sub(0.2).div(0.86),
    cloudUv.y.sub(bottomY).div(0.54),
  ).length().add(noiseOffsetA.mul(0.74));
  const leftMask = smoothstep(0.62, 1.08, leftDistance).oneMinus();
  const rightMask = smoothstep(0.6, 1.06, rightDistance).oneMinus();
  const topMask = smoothstep(0.58, 1.05, topDistance).oneMinus();
  const bottomMask = smoothstep(0.6, 1.07, bottomDistance).oneMinus();

  const innerDensity = smoothstep(0.48, 0.82, progress).mul(0.62);
  const denseAlpha = mix(cloudAlpha, 1, innerDensity);
  const denseAlphaB = mix(cloudAlphaB, 1, innerDensity);
  const leftAlpha = denseAlpha.mul(leftMask);
  const rightAlpha = denseAlphaB.mul(rightMask);
  const topAlpha = denseAlphaB.mul(topMask);
  const bottomAlpha = denseAlpha.mul(bottomMask);
  const layeredAlpha = leftAlpha.oneMinus()
    .mul(rightAlpha.oneMinus())
    .mul(topAlpha.oneMinus())
    .mul(bottomAlpha.oneMinus())
    .oneMinus();
  const finalMist = smoothstep(0.72, 0.86, progress);
  const opacityNode = mix(layeredAlpha, 1, finalMist);
  const brightness = calculateCloudBrightness(0.61, [
    [broad, 0.18],
    [broadB, 0.14],
    [detail, 0.05],
  ]);
  const cloudColor = createCloudColor(shadowColor, lightColor, brightness);

  return {
    colorNode: mix(cloudColor, lightColor, finalMist.mul(0.72)),
    opacityNode,
    progress,
    aspect,
  };
}
