import * as THREE from 'three';
import type Node from 'three/src/nodes/core/Node.js';
import { positionLocal, uniform } from 'three/tsl';
import { valueNoise3D } from './proceduralNoise';

export type DissolveUniforms = {
  uProgress: ReturnType<typeof uniform<number>>;
  uFreq: ReturnType<typeof uniform<number>>;
  uEdge: ReturnType<typeof uniform<number>>;
  uEdgeColor: ReturnType<typeof uniform<THREE.Color>>;
  uEdgeIntensity: ReturnType<typeof uniform<number>>;
};

export function createDissolveUniforms(overrides?: Partial<{
  progress: number;
  freq: number;
  edge: number;
  edgeColor: THREE.ColorRepresentation;
  edgeIntensity: number;
}>): DissolveUniforms {
  return {
    uProgress: uniform(overrides?.progress ?? 1),
    uFreq: uniform(overrides?.freq ?? 4),
    uEdge: uniform(overrides?.edge ?? 0.1),
    uEdgeColor: uniform(new THREE.Color(overrides?.edgeColor ?? '#7cf3ff')),
    uEdgeIntensity: uniform(overrides?.edgeIntensity ?? 2),
  };
}

export function createDissolveShader(uniforms: DissolveUniforms): {
  visibleNode: Node;
  edgeLightNode: Node;
} {
  const noise = valueNoise3D(positionLocal.mul(uniforms.uFreq));
  const visibleNode = noise.greaterThanEqual(uniforms.uProgress);
  const edgeWidth = uniforms.uEdge.max(0.0001);
  const edgeAmount = noise.lessThan(uniforms.uProgress.add(edgeWidth)).select(
    noise.sub(uniforms.uProgress).div(edgeWidth).oneMinus().clamp(0, 1),
    0,
  );
  const edgeLightNode = uniforms.uEdgeColor.mul(uniforms.uEdgeIntensity).mul(edgeAmount);
  return { visibleNode, edgeLightNode };
}
