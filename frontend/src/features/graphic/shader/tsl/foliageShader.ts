import {
  attribute,
  cameraProjectionMatrix,
  color,
  dot,
  mix,
  modelViewMatrix,
  normalWorld,
  positionLocal,
  positionWorld,
  uniform,
  vec4,
} from 'three/tsl';
import { planetBounceUniforms } from '@/features/graphic/planetBounceTexture';
import { snowGlobePalette } from '@/features/graphic/visualPalette';

export function createFoliageShader(scale: number, snowCoverage: number) {
  const viewCenter = modelViewMatrix.mul(vec4(positionLocal, 1));
  const billboardOffset = attribute('leafCorner', 'vec2').mul(scale);
  const vertexNode = cameraProjectionMatrix.mul(
    viewCenter.add(vec4(billboardOffset, 0, 0)),
  );
  const planetCenter = uniform(planetBounceUniforms.uPlanetCenter.value);
  const radialUp = positionWorld.sub(planetCenter).normalize();
  const snowMask = dot(normalWorld, radialUp)
    .smoothstep(0.16, 0.72)
    .mul(snowCoverage);
  const colorNode = mix(
    attribute('color', 'vec3'),
    color(snowGlobePalette.snow),
    snowMask,
  );

  return { vertexNode, colorNode };
}
