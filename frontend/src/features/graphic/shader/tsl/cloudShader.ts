import { RaymarchingBox } from 'three/addons/tsl/utils/Raymarching.js';
import {
  Fn,
  cameraPosition,
  color,
  float,
  modelWorldMatrixInverse,
  smoothstep,
  time,
  vec3,
  vec4,
} from 'three/tsl';
import {
  cloudSeed,
  normalizeVolumetricCloudLight,
  combineCloudNoise,
  createCloudColor,
  createCloudSeedOffset,
  sampleCloudVolumeNoise,
  thresholdCloudDensity,
} from './cloudNoise';

const VOLUME_STEPS = 32;
const STEP_ABSORPTION = 4.8 / VOLUME_STEPS;

export function createCloudShader(seed: number, opacity: number, speed: number) {
  const centerHeight = (cloudSeed(seed, 1) - 0.5) * 0.1;
  const leftHeight = (cloudSeed(seed, 2) - 0.5) * 0.24;
  const rightHeight = (cloudSeed(seed, 3) - 0.5) * 0.22;
  const crownX = (cloudSeed(seed, 4) - 0.5) * 0.32;
  const crownHeight = 0.1 + cloudSeed(seed, 5) * 0.2;
  const depthOffset = (cloudSeed(seed, 6) - 0.5) * 0.2;
  const leftScale = 2.7 + cloudSeed(seed, 7) * 1.4;
  const middleScale = 2.05 + cloudSeed(seed, 8) * 0.85;
  const crownScale = 3.1 + cloudSeed(seed, 9) * 2;
  const rightScale = 2.8 + cloudSeed(seed, 10) * 1.8;
  const satelliteScale = 4.1 + cloudSeed(seed, 11) * 2.2;

  const cloudOutput = Fn(() => {
    const transmittance = float(1).toVar();
    const accumulatedLight = float(0).toVar();
    const seedOffset = createCloudSeedOffset(seed, [5.17, 2.31, 7.83]);
    const localCamera = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
    const horizonFade = smoothstep(0.1, 0.34, localCamera.normalize().z.abs());

    RaymarchingBox(VOLUME_STEPS, ({ positionRay }) => {
      // seed별 덩어리 위치와 크기를 바꿔 반복되는 외곽 방지
      const left = float(0.58 + cloudSeed(seed, 12) * 0.14).sub(
        positionRay
          .sub(vec3(-0.23 - cloudSeed(seed, 13) * 0.08, leftHeight, depthOffset))
          .mul(vec3(leftScale, leftScale * 1.08, leftScale * 1.16))
          .length(),
      );
      const middle = float(0.66 + cloudSeed(seed, 14) * 0.16).sub(
        positionRay
          .sub(vec3((cloudSeed(seed, 15) - 0.5) * 0.1, centerHeight, -depthOffset * 0.5))
          .mul(vec3(middleScale, middleScale * 1.12, middleScale * 1.08))
          .length(),
      );
      const crown = float(0.48 + cloudSeed(seed, 16) * 0.15).sub(
        positionRay
          .sub(vec3(crownX, crownHeight, -depthOffset))
          .mul(vec3(crownScale, crownScale * 0.92, crownScale * 1.1))
          .length(),
      );
      const right = float(0.52 + cloudSeed(seed, 17) * 0.16).sub(
        positionRay
          .sub(vec3(0.22 + cloudSeed(seed, 18) * 0.13, rightHeight, depthOffset * 0.7))
          .mul(vec3(rightScale, rightScale * 1.14, rightScale * 1.08))
          .length(),
      );
      const satellite = float(0.38 + cloudSeed(seed, 19) * 0.12).sub(
        positionRay
          .sub(vec3(
            (cloudSeed(seed, 20) - 0.5) * 0.72,
            (cloudSeed(seed, 21) - 0.5) * 0.35,
            (cloudSeed(seed, 22) - 0.5) * 0.3,
          ))
          .mul(vec3(satelliteScale, satelliteScale * 1.05, satelliteScale * 1.12))
          .length(),
      );
      const shape = left.max(middle).max(crown).max(right).max(satellite);

      const movingPoint = positionRay
        .mul(vec3(3.1, 4.0, 3.45))
        .add(seedOffset)
        .add(vec3(time.mul(speed), 0, time.mul(speed * 0.24)));
      const broadNoise = sampleCloudVolumeNoise(movingPoint, 0.16, time);
      const detailNoise = sampleCloudVolumeNoise(movingPoint.mul(2.17).add(19.4), 0.21, time);
      const noiseDensity = combineCloudNoise(broadNoise, 0.52, detailNoise, 0.16);
      const density = thresholdCloudDensity(shape.add(noiseDensity).sub(0.16), 0.075, 0.34);

      const effectiveOpacity = opacity * STEP_ABSORPTION;
      const sampleAlpha = density.mul(effectiveOpacity).mul(horizonFade).mul(transmittance);
      const heightLight = positionRay.y.add(0.5).mul(0.24);
      const localLight = density.mul(-0.18)
        .add(broadNoise.mul(0.2))
        .add(heightLight)
        .add(0.72)
        .clamp(0.35, 1);
      accumulatedLight.addAssign(sampleAlpha.mul(localLight));
      transmittance.mulAssign(density.mul(effectiveOpacity).mul(horizonFade).oneMinus());
    });

    const alpha = transmittance.oneMinus();
    const brightness = normalizeVolumetricCloudLight(accumulatedLight, alpha);
    const cloudColor = createCloudColor(color('#c7d7de'), color('#ffffff'), brightness);
    return vec4(cloudColor, alpha);
  })().toVar();

  return {
    colorNode: cloudOutput.rgb,
    opacityNode: cloudOutput.a,
  };
}
