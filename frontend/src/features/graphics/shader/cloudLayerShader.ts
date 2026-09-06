import {
  cameraPosition,
  color,
  mix,
  mx_fractal_noise_float,
  positionWorld,
  smoothstep,
  time,
  vec3,
} from 'three/tsl';

export function createCloudLayerShader(seed: number, opacity: number) {
  const skyDirection = positionWorld.normalize();
  const observerUp = cameraPosition.normalize();
  const elevation = skyDirection.dot(observerUp).clamp(-0.1, 1);
  const drift = vec3(time.mul(0.0018), 0, time.mul(0.0007));
  const seedOffset = vec3(seed * 4.13, seed * 7.71, seed * 2.57);

  // 구면 좌표의 연속 노이즈로 이음새와 개별 구름 윤곽 반복 방지
  const broad = mx_fractal_noise_float(
    skyDirection.mul(1.35).add(seedOffset).add(drift),
    4,
    2,
    0.5,
  ).mul(0.286).add(0.5);
  const medium = mx_fractal_noise_float(
    skyDirection.mul(3.6).add(seedOffset.mul(1.73)).add(drift.mul(1.35)),
    3,
    2.1,
    0.5,
  ).mul(0.286).add(0.5);
  const detail = mx_fractal_noise_float(
    skyDirection.mul(9).add(seedOffset.mul(2.41)).add(drift.mul(1.8)),
    2,
    2.2,
    0.48,
  ).mul(0.34).add(0.5);

  // 지평선 위의 낮고 넓은 구름띠만 남기는 고도 마스크
  const aboveHorizon = smoothstep(-0.04, 0.1, elevation);
  const lowSky = smoothstep(0.48, 0.86, elevation).oneMinus();
  const cloudBand = aboveHorizon.mul(lowSky);
  const horizon = smoothstep(0.08, 0.48, elevation).oneMinus();
  const coverage = broad.mul(0.64)
    .add(medium.mul(0.27))
    .add(detail.mul(0.09))
    .add(horizon.mul(0.035));

  // 높은 임계값으로 맑은 영역을 확보하고 솟은 적운 윤곽만 연결
  const body = smoothstep(0.53, 0.65, coverage);
  const softEdge = smoothstep(0.46, 0.59, coverage).mul(0.24);
  const sparseUpperCloud = smoothstep(0.66, 0.76, coverage)
    .mul(smoothstep(0.4, 0.78, elevation))
    .mul(0.16);
  const alpha = body.mul(0.74)
    .add(softEdge)
    .mul(cloudBand)
    .add(sparseUpperCloud)
    .mul(opacity);
  const brightness = broad.mul(0.13).add(elevation.mul(0.06)).add(0.79).clamp(0, 1);

  return {
    colorNode: mix(color('#d5e0e5'), color('#fffdf8'), brightness),
    opacityNode: alpha,
  };
}
