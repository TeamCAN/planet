import {
  attribute,
  cameraProjectionMatrix,
  cameraViewMatrix,
  positionWorld,
  time,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { createSnowCoveredVertexColorNode } from './snowCoverageShader';
import { windUniforms } from '@/features/weather/windUniforms';

function createWindMotion(scale: number) {
  const spatialPhase = positionWorld.dot(vec3(0.73, 1.17, 0.91));
  const alongWindSway = time.mul(1.55).add(spatialPhase.mul(0.16)).sin();
  const crossWindSway = time.mul(1.08).add(spatialPhase.mul(0.11)).add(1.9).sin();
  const leafFlutter = time.mul(3.8).add(spatialPhase.mul(0.47)).sin()
    .mul(windUniforms.gust);
  const fineFlutter = time.mul(3.05).add(spatialPhase.mul(0.71)).add(2.6).sin()
    .mul(windUniforms.gust);
  const windStrength = windUniforms.strength.clamp(0, 2);
  const motionStrength = windStrength.mul(windStrength.mul(0.4).add(0.75));
  const rotation = alongWindSway.mul(motionStrength.mul(0.045))
    .add(leafFlutter.mul(motionStrength.mul(0.055).add(0.006)));
  const rotationSin = rotation.sin();
  const rotationCos = rotation.cos();
  const corner = attribute('leafCorner', 'vec2').mul(uniform(scale));
  const foliageFlex = attribute('foliageFlex', 'float');
  const radialUp = positionWorld.normalize();
  const tangentWind = windUniforms.direction
    .sub(radialUp.mul(windUniforms.direction.dot(radialUp)))
    .normalize();
  const viewWind = cameraViewMatrix.mul(vec4(tangentWind, 0)).xy;
  const windAxis = viewWind.div(viewWind.length().max(0.0001));
  const crossWindAxis = vec2(windAxis.y.negate(), windAxis.x);
  const movementScale = uniform(scale).mul(motionStrength).mul(foliageFlex);
  const centerOffset = windAxis
    .mul(alongWindSway.mul(movementScale).mul(4))
    .add(crossWindAxis.mul(crossWindSway.mul(movementScale).mul(1.3)))
    .add(windAxis.mul(leafFlutter.mul(movementScale).mul(0.45)))
    .add(crossWindAxis.mul(fineFlutter.mul(movementScale).mul(0.65)));

  const billboardOffset = vec2(
    corner.x.mul(rotationCos).sub(corner.y.mul(rotationSin)),
    corner.x.mul(rotationSin).add(corner.y.mul(rotationCos)),
  );

  // 가지 접점은 고정하고 군집 외곽으로 갈수록 큰 타원 운동 적용
  return { billboardOffset, centerOffset };
}

export function createFoliageShader(scale: number, snowCoverage: number) {
  const motion = createWindMotion(scale);
  const viewCenter = cameraViewMatrix.mul(vec4(positionWorld, 1))
    .add(vec4(motion.centerOffset, 0, 0));
  const vertexNode = cameraProjectionMatrix.mul(
    viewCenter.add(vec4(motion.billboardOffset, 0, 0)),
  );
  const colorNode = snowCoverage === 0
    ? attribute('color', 'vec3')
    : createSnowCoveredVertexColorNode({ coverage: snowCoverage });

  return { vertexNode, colorNode };
}

export function createFoliageShadowVertexNode() {
  const viewPosition = cameraViewMatrix.mul(vec4(positionWorld, 1));
  return cameraProjectionMatrix.mul(viewPosition);
}
