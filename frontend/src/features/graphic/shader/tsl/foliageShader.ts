import {
  attribute,
  cameraProjectionMatrix,
  cameraViewMatrix,
  positionWorld,
  time,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import { createSnowCoveredVertexColorNode } from './snowCoverageShader';
import { windUniforms } from '@/features/weather/windUniforms';

function createWindDisplacedWorldPosition() {
  const radialUp = positionWorld.normalize();
  const tangentWind = windUniforms.direction
    .sub(radialUp.mul(windUniforms.direction.dot(radialUp)))
    .normalize();
  const spatialPhase = positionWorld.dot(vec3(0.73, 1.17, 0.91));
  const broadSway = time.mul(2.15).add(spatialPhase.mul(0.18)).sin()
    .mul(0.35)
    .add(0.65);
  const leafFlutter = time.mul(6.8).add(spatialPhase.mul(0.63)).sin()
    .mul(windUniforms.gust)
    .mul(windUniforms.strength.mul(0.11).add(0.025));
  // The quadratic response keeps clear-weather motion restrained while making
  // heavy snow and blizzards bend the canopy unmistakably.
  const windResponse = windUniforms.strength
    .mul(windUniforms.strength.mul(0.32).add(0.78));
  const displacement = windResponse
    .mul(broadSway.add(leafFlutter))
    .mul(0.82);

  return positionWorld
    .add(tangentWind.mul(displacement))
    .add(radialUp.mul(displacement.mul(0.16).mul(broadSway)));
}

export function createFoliageShader(scale: number, snowCoverage: number) {
  const viewCenter = cameraViewMatrix.mul(vec4(createWindDisplacedWorldPosition(), 1));
  const billboardOffset = attribute('leafCorner', 'vec2').mul(uniform(scale));
  const vertexNode = cameraProjectionMatrix.mul(
    viewCenter.add(vec4(billboardOffset, 0, 0)),
  );
  const colorNode = createSnowCoveredVertexColorNode({ coverage: snowCoverage });

  return { vertexNode, colorNode };
}

export function createFoliageShadowVertexNode() {
  const viewPosition = cameraViewMatrix.mul(vec4(createWindDisplacedWorldPosition(), 1));
  return cameraProjectionMatrix.mul(viewPosition);
}
