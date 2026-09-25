import * as THREE from 'three';
import {
  attribute,
  cameraPosition,
  color,
  faceDirection,
  float,
  mix,
  normalViewGeometry,
  normalWorld,
  positionLocal,
  positionView,
  positionWorld,
  refract,
  smoothstep,
  texture,
  triplanarTexture,
  vec3,
} from 'three/tsl';
import { valueNoise3D } from './proceduralNoise';
import { snowGlobePalette } from '@/features/graphic/visualPalette';

export function createIcePlateShader(subtle = false, snowTexture?: THREE.Texture) {
  const position = positionLocal;
  const vertexColor = attribute('color', 'vec3');
  const viewDirection = cameraPosition.sub(positionWorld).normalize();
  const interiorRay = refract(viewDirection.negate(), position.normalize(), 1 / 1.31);

  const broad = valueNoise3D(position.mul(0.044));
  const deep = valueNoise3D(position.add(interiorRay.mul(4.7)).mul(0.16).add(vec3(37.6, 11.2, 63.5)));
  const middle = valueNoise3D(position.add(interiorRay.mul(2.1)).mul(0.34).add(vec3(9.4, 41.8, 23.1)));
  const fine = valueNoise3D(position.mul(0.88).add(vec3(4.6, 84.1, 13.7)));
  const edge = smoothstep(0.1, 0.3, vertexColor.g);
  const cloudyField = broad.mul(0.3).add(deep.mul(0.4)).add(middle.mul(0.3));
  const cloudyMask = smoothstep(0.38, 0.72, cloudyField);
  const edgeFrost = smoothstep(0.45, 0.7, middle.mul(0.65).add(fine.mul(0.35))).mul(edge);
  const snowShape = valueNoise3D(position.mul(vec3(0.014, 0.045, 0.023)).add(vec3(7.3, 17.2, 4.5)));
  const snowEdgeDetail = valueNoise3D(position.mul(0.24).add(vec3(43.1, 8.7, 19.4)));
  const snowGrain = valueNoise3D(position.mul(1.1).add(vec3(12.8, 63.2, 4.9)));
  const driftField = snowShape.add(snowEdgeDetail.sub(0.5).mul(0.16))
    .add(snowGrain.sub(0.5).mul(0.035));
  const topFacing = smoothstep(0.5, 0.85, normalWorld.dot(positionWorld.normalize()));
  const snowDrift = smoothstep(0.565, 0.635, driftField).mul(topFacing);

  const deepBlue = color(new THREE.Color('#153f59'));
  const cloudBlue = color(new THREE.Color('#568da4'));
  const frostBlue = color(new THREE.Color('#8cb9c8'));
  const snowWhite = color(new THREE.Color(snowGlobePalette.snow));
  const snowTextureColor = snowTexture
    ? triplanarTexture(texture(snowTexture), null, null, float(0.035)).rgb
    : null;
  const snowSurfaceColor = snowTextureColor
    ? snowWhite.mul(snowTextureColor.sub(vec3(0.82, 0.83, 0.85)).mul(0.65).add(1))
    : snowWhite;
  const underIce = mix(vertexColor, deepBlue, deep.oneMinus().mul(0.09));
  const clouded = mix(underIce, cloudBlue, cloudyMask.mul(0.12));
  const frosted = mix(clouded, frostBlue, edgeFrost.mul(0.24));
  const iceSurfaceColor = mix(frosted, frostBlue, normalWorld.dot(viewDirection).clamp(0, 1).oneMinus().mul(0.07));
  const snowed = mix(iceSurfaceColor, snowSurfaceColor, snowDrift);

  const slopeX = positionView.dFdx().normalize();
  const slopeY = positionView.dFdy().normalize();
  const crossX = slopeY.cross(normalViewGeometry);
  const crossY = normalViewGeometry.cross(slopeX);
  const determinant = slopeX.dot(crossX).mul(faceDirection);
  const relief = determinant.sign().mul(crossX.mul(fine.dFdx()).add(crossY.mul(fine.dFdy()))).mul(0.025);
  const surfaceNormal = determinant.abs().mul(normalViewGeometry).sub(relief).normalize();

  return {
    colorNode: subtle
      ? mix(vertexColor, cloudBlue, broad.mul(0.09))
      : snowed,
    roughnessNode: subtle
      ? fine.mul(0).add(0.82)
      : mix(mix(0.18, 0.29, fine.mul(0.62).add(edge.mul(0.38))), 0.95, snowDrift),
    normalNode: subtle ? normalViewGeometry : mix(surfaceNormal, normalViewGeometry, snowDrift).normalize(),
  };
}
