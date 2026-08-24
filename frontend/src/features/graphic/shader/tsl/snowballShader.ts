import { Color, type ColorRepresentation } from 'three';
import { cameraPosition, color, normalWorld, positionWorld } from 'three/tsl';

interface SnowballRimShaderParams {
  color?: ColorRepresentation;
  intensity?: number;
  innerEdge?: number;
  outerEdge?: number;
  softness?: number;
}

export function createSnowballRimEmissiveNode({
  color: rimColor = '#bfeaff',
  intensity = 0.65,
  innerEdge = 0.18,
  outerEdge = 0.82,
  softness = 1.35,
}: SnowballRimShaderParams = {}) {
  const viewDirection = cameraPosition.sub(positionWorld).normalize();
  const fresnel = normalWorld
    .dot(viewDirection)
    .abs()
    .oneMinus()
    .smoothstep(innerEdge, outerEdge)
    .pow(softness);

  return color(new Color(rimColor)).mul(fresnel.mul(intensity));
}
