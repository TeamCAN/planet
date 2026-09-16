import * as THREE from 'three';
import { planetSettings } from '@/features/planet/constants';
import type { PlanetBounceMapData } from '@/features/planet/planetBounceMapData';
import { snowGlobePalette } from './visualPalette';

const fallbackColor = new THREE.Color(snowGlobePalette.snow);

function createFace(data: Uint8Array, size: number): THREE.DataTexture {
  const face = new THREE.DataTexture(
    data,
    size,
    size,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  face.colorSpace = THREE.LinearSRGBColorSpace;
  face.needsUpdate = true;
  return face;
}

const fallbackPixel = new Uint8Array([
  Math.round(fallbackColor.r * 255),
  Math.round(fallbackColor.g * 255),
  Math.round(fallbackColor.b * 255),
  0,
]);
const bounceTexture = new THREE.CubeTexture<THREE.DataTexture>(
  Array.from({ length: 6 }, () => createFace(fallbackPixel.slice(), 1)),
);
bounceTexture.colorSpace = THREE.LinearSRGBColorSpace;
bounceTexture.magFilter = THREE.LinearFilter;
bounceTexture.minFilter = THREE.LinearMipmapLinearFilter;
bounceTexture.generateMipmaps = true;
bounceTexture.needsUpdate = true;

export const planetBounceUniforms = {
  uPlanetBounceMap: { value: bounceTexture },
  uPlanetCenter: { value: new THREE.Vector3() },
  uSurfaceMinRadius: { value: planetSettings.radius },
  uSurfaceRadiusRange: { value: 1 },
  uBounceFalloff: { value: 50 },
  uBounceMaxAltitude: { value: 6 },
  uBounceStrength: { value: 0.5 },
  uBounceWrap: { value: 0.2 },
  uBounceSaturation: { value: 1.25 },
  uBounceSunDirection: { value: new THREE.Vector3(0, 1, 0) },
  uBounceSunColor: { value: new THREE.Color('#fffaf0') },
  uBounceSunIntensity: { value: 1.5 },
  uBounceSkyColor: { value: new THREE.Color('#c7ddf3') },
  uBounceSkyIntensity: { value: 1 },
};

export function updatePlanetBounceMaxAltitude(maxAltitude: number): void {
  planetBounceUniforms.uBounceMaxAltitude.value = Math.max(0, maxAltitude);
}

export function updatePlanetBounceTexture(data: PlanetBounceMapData): void {
  bounceTexture.images = data.faces.map((face) => createFace(face, data.size));
  bounceTexture.needsUpdate = true;
  planetBounceUniforms.uSurfaceMinRadius.value = data.minRadius;
  planetBounceUniforms.uSurfaceRadiusRange.value = data.radiusRange;
}

export function updatePlanetBounceLighting(
  sunDirection: THREE.Vector3,
  sunColor: THREE.Color,
  sunIntensity: number,
  skyColor: THREE.Color,
  skyIntensity: number,
): void {
  planetBounceUniforms.uBounceSunDirection.value.copy(sunDirection);
  planetBounceUniforms.uBounceSunColor.value.copy(sunColor);
  planetBounceUniforms.uBounceSunIntensity.value = sunIntensity;
  planetBounceUniforms.uBounceSkyColor.value.copy(skyColor);
  planetBounceUniforms.uBounceSkyIntensity.value = skyIntensity;
}
