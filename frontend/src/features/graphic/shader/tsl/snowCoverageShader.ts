import {
  attribute,
  color,
  dot,
  mix,
  normalWorld,
  positionWorld,
  sin,
  uniform,
  vec3,
} from 'three/tsl';
import { planetBounceUniforms } from '@/features/graphic/planetBounceTexture';
import { snowGlobePalette } from '@/features/graphic/visualPalette';

export interface SnowCoverageShaderParams {
  readonly coverage: number;
  readonly minimumSlope?: number;
  readonly fullCoverageSlope?: number;
  readonly breakup?: number;
}

export function createSnowCoveredVertexColorNode({
  coverage,
  minimumSlope = 0.16,
  fullCoverageSlope = 0.72,
  breakup = 0,
}: SnowCoverageShaderParams) {
  const planetCenter = uniform(planetBounceUniforms.uPlanetCenter.value);
  const coverageValue = uniform(coverage);
  const minimumSlopeValue = uniform(minimumSlope);
  const fullCoverageSlopeValue = uniform(fullCoverageSlope);
  const breakupValue = uniform(breakup);
  const radialUp = positionWorld.sub(planetCenter).normalize();
  const surfaceVariation = sin(dot(positionWorld, vec3(0.73, 1.13, 0.91)))
    .mul(breakupValue);
  const snowMask = dot(normalWorld, radialUp)
    .add(surfaceVariation)
    .smoothstep(minimumSlopeValue, fullCoverageSlopeValue)
    .mul(coverageValue);

  return mix(
    attribute('color', 'vec3'),
    color(snowGlobePalette.snow),
    snowMask,
  );
}
