import * as THREE from 'three';
import {
  cameraPosition,
  positionWorld,
  smoothstep,
  time,
  uniform,
  vec3,
} from 'three/tsl';
import {
  combineCloudNoise,
  calculateCloudBrightness,
  createCloudColor,
  createCloudSeedOffset,
  sampleCloudFractalNoise,
  softenCloudDensity,
} from './cloudNoise';

export function createCloudLayerShader(seed: number, opacity: number, cameraCentered = false) {
  const skyDirection = (cameraCentered
    ? positionWorld.sub(cameraPosition).normalize()
    : positionWorld.normalize()).toVar();
  const observerUp = cameraCentered ? vec3(0, 1, 0) : cameraPosition.normalize();
  const elevation = skyDirection.dot(observerUp).clamp(-0.35, 1);
  const drift = vec3(time.mul(0.0018), 0, time.mul(0.0007));
  const seedOffset = createCloudSeedOffset(seed, [4.13, 7.71, 2.57]);
  const shadowColor = uniform(new THREE.Color('#d7dbd8'));
  const lightColor = uniform(new THREE.Color('#fffdf8'));
  const timeOpacity = uniform(1);

  // 구면 좌표의 연속 노이즈로 이음새와 개별 구름 윤곽 반복 방지
  const broad = sampleCloudFractalNoise(
    skyDirection.mul(cameraCentered ? 2.2 : 1.35).add(seedOffset).add(drift),
    { octaves: 4 },
  ).toVar();
  const medium = sampleCloudFractalNoise(
    skyDirection.mul(cameraCentered ? 5.2 : 3.6).add(seedOffset.mul(1.73)).add(drift.mul(1.35)),
    { octaves: 3, lacunarity: 2.1 },
  ).toVar();
  const detail = sampleCloudFractalNoise(
    skyDirection.mul(9).add(seedOffset.mul(2.41)).add(drift.mul(1.8)),
    { octaves: 2, lacunarity: 2.2, diminish: 0.48, normalization: 0.34 },
  ).toVar();

  // 지평선 위의 낮고 넓은 구름띠만 남기는 고도 마스크
  const aboveHorizon = cameraCentered
    ? smoothstep(-0.32, -0.08, elevation)
    : smoothstep(-0.04, 0.1, elevation);
  const lowSky = cameraCentered
    ? smoothstep(0.24, 0.68, elevation).oneMinus()
    : smoothstep(0.48, 0.86, elevation).oneMinus();
  const cloudBand = aboveHorizon.mul(lowSky);
  const horizon = cameraCentered
    ? smoothstep(-0.12, 0.34, elevation).oneMinus()
    : smoothstep(0.08, 0.48, elevation).oneMinus();
  const coverage = combineCloudNoise(broad, 0.64, detail, 0.09, medium, 0.27)
    .add(horizon.mul(0.035)).toVar();

  // 높은 임계값으로 맑은 영역을 확보하고 솟은 적운 윤곽만 연결
  const density = softenCloudDensity(coverage, cameraCentered
    ? { body: [0.5, 0.58], edge: [0.455, 0.54], edgeOpacity: 0.18 }
    : { body: [0.525, 0.615], edge: [0.465, 0.56], edgeOpacity: 0.17 });
  const sparseUpperCloud = smoothstep(0.63, 0.74, coverage)
    .mul(smoothstep(0.4, 0.78, elevation))
    .mul(0.14);
  const entryCloudBank = cameraCentered
    ? smoothstep(0.42, 0.55, broad).mul(horizon).mul(0.42)
    : 0;
  const alpha = density.body.mul(0.82)
    .add(density.softEdge)
    .mul(cloudBand)
    .add(sparseUpperCloud)
    .add(entryCloudBank)
    .mul(opacity)
    .mul(timeOpacity);
  const brightness = calculateCloudBrightness(cameraCentered ? 0.54 : 0.82, [
    [broad, cameraCentered ? 0.18 : 0.13],
    [elevation, cameraCentered ? 0.1 : 0.06],
  ]);

  return {
    colorNode: createCloudColor(shadowColor, lightColor, brightness),
    opacityNode: alpha,
    shadowColor,
    lightColor,
    timeOpacity,
  };
}
