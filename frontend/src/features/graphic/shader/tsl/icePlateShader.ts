import { attribute, min, mix, positionLocal, smoothstep } from 'three/tsl';
import { valueNoise3D } from './proceduralNoise';

export function createIcePlateShader(subtle = false) {
  const vertexColor = attribute('color', 'vec3');
  const crackMask = smoothstep(0.92, 0.995, min(vertexColor.r, min(vertexColor.g, vertexColor.b)));
  const broadNoise = valueNoise3D(positionLocal.mul(0.22));
  const iceRoughness = subtle
    ? broadNoise.mul(0).add(0.9)
    : broadNoise.sub(0.5).mul(0.07).add(0.4).clamp(0.35, 0.47);
  return {
    roughnessNode: mix(
      iceRoughness,
      0.82,
      crackMask,
    ),
    transmissionNode: crackMask.oneMinus().mul(subtle ? 0 : 0.07),
  };
}
