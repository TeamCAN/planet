import * as THREE from 'three';
import type Node from 'three/src/nodes/core/Node.js';
import {
  float,
  mix,
  mx_fractal_noise_float,
  smoothstep,
  triNoise3D,
  vec3,
} from 'three/tsl';

interface FractalNoiseOptions {
  octaves: number;
  lacunarity?: number;
  diminish?: number;
  normalization?: number;
}

interface CloudDensityOptions {
  body: [number, number];
  edge: [number, number];
  bodyOpacity?: number;
  edgeOpacity?: number;
}

type CloudLightContribution = readonly [value: Node, weight: number];

const cloudTimePalette = {
  dayShadow: new THREE.Color('#d7d9d5'),
  dayLight: new THREE.Color('#fffdf8'),
  nightShadow: new THREE.Color('#4f5a75'),
  nightLight: new THREE.Color('#909bb7'),
  dawnShadow: new THREE.Color('#b9989d'),
  dawnLight: new THREE.Color('#f8d4c1'),
  duskShadow: new THREE.Color('#9b8595'),
  duskLight: new THREE.Color('#f0c2ab'),
};

export function cloudSeed(seed: number, salt: number) {
  const value = Math.sin(seed * 91.73 + salt * 37.19) * 43758.5453;
  return value - Math.floor(value);
}

export function createCloudSeedOffset(
  seed: number,
  factors: [number, number, number],
) {
  return vec3(seed * factors[0], seed * factors[1], seed * factors[2]);
}

export function sampleCloudFractalNoise(point: Node, {
  octaves,
  lacunarity = 2,
  diminish = 0.5,
  normalization = 0.286,
}: FractalNoiseOptions) {
  return mx_fractal_noise_float(point, octaves, lacunarity, diminish)
    .mul(normalization)
    .add(0.5);
}

export function sampleCloudVolumeNoise(point: Node, amplitude: number, animation: Node) {
  return triNoise3D(point, amplitude, animation);
}

export function combineCloudNoise(
  lowFrequency: Node,
  lowWeight: number,
  highFrequency: Node,
  highWeight: number,
  mediumFrequency?: Node,
  mediumWeight = 0,
) {
  const density = lowFrequency.mul(lowWeight).add(highFrequency.mul(highWeight));
  return mediumFrequency ? density.add(mediumFrequency.mul(mediumWeight)) : density;
}

export function thresholdCloudDensity(value: Node, start: number, end: number) {
  return smoothstep(start, end, value);
}

export function softenCloudDensity(value: Node, {
  body,
  edge,
  bodyOpacity = 1,
  edgeOpacity = 0.25,
}: CloudDensityOptions) {
  const cloudBody = thresholdCloudDensity(value, body[0], body[1]);
  const softEdge = thresholdCloudDensity(value, edge[0], edge[1]).mul(edgeOpacity);

  return {
    body: cloudBody,
    softEdge,
    alpha: cloudBody.mul(bodyOpacity).add(softEdge).clamp(0, 1),
  };
}

export function createCloudColor(shadowColor: Node, lightColor: Node, brightness: Node) {
  return mix(shadowColor, lightColor, brightness.clamp(0, 1));
}

export function calculateCloudBrightness(
  base: number,
  contributions: readonly CloudLightContribution[],
) {
  return contributions
    .reduce<Node>((brightness, [value, weight]) => brightness.add(value.mul(weight)), float(base))
    .clamp(0, 1);
}

export function normalizeVolumetricCloudLight(accumulatedLight: Node, alpha: Node) {
  return accumulatedLight.div(alpha.max(0.001)).clamp(0, 1);
}

export function calculateCloudTimeColors(solarElevation: number, isRising: boolean) {
  const daylight = THREE.MathUtils.smoothstep(solarElevation, -0.2, 0.32);
  const twilight = 1 - THREE.MathUtils.smoothstep(Math.abs(solarElevation), 0.25, 0.58);
  const twilightShadow = isRising ? cloudTimePalette.dawnShadow : cloudTimePalette.duskShadow;
  const twilightLight = isRising ? cloudTimePalette.dawnLight : cloudTimePalette.duskLight;

  return {
    shadowColor: cloudTimePalette.nightShadow.clone()
      .lerp(cloudTimePalette.dayShadow, daylight)
      .lerp(twilightShadow, twilight * 0.58),
    lightColor: cloudTimePalette.nightLight.clone()
      .lerp(cloudTimePalette.dayLight, daylight)
      .lerp(twilightLight, twilight * 0.64),
    opacity: THREE.MathUtils.lerp(0.62, 1, daylight) + twilight * 0.08,
  };
}
