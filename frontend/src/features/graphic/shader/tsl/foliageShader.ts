import {
  attribute,
  cameraProjectionMatrix,
  modelViewMatrix,
  positionLocal,
  vec4,
} from 'three/tsl';
import { createSnowCoveredVertexColorNode } from './snowCoverageShader';

export function createFoliageShader(scale: number, snowCoverage: number) {
  const viewCenter = modelViewMatrix.mul(vec4(positionLocal, 1));
  const billboardOffset = attribute('leafCorner', 'vec2').mul(scale);
  const vertexNode = cameraProjectionMatrix.mul(
    viewCenter.add(vec4(billboardOffset, 0, 0)),
  );
  const colorNode = createSnowCoveredVertexColorNode({ coverage: snowCoverage });

  return { vertexNode, colorNode };
}
