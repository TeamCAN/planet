/// <reference lib="webworker" />

import * as THREE from 'three';
import Geometry from './Geometry';

type GeometryArray = Float32Array | Uint8Array | Uint16Array | Uint32Array;

export interface GeometryAttributePayload {
  name: string;
  itemSize: number;
  normalized: boolean;
  array: GeometryArray;
}

export interface GeometryChunkPayload {
  attributes: GeometryAttributePayload[];
}

export type PlanetGeometryWorkerResponse =
  | { type: 'progress'; progress: number }
  | {
      type: 'complete';
      terrain: GeometryChunkPayload[];
      water: GeometryChunkPayload[];
    }
  | { type: 'error'; error: string };

const worker = self as unknown as DedicatedWorkerGlobalScope;

worker.onmessage = () => {
  let lastReported = -1;
  const geometry = new Geometry((kind, progress) => {
    const combined = kind === 'terrain' ? progress * 0.9 : 0.9 + progress * 0.1;
    if (combined - lastReported < 0.005 && combined < 1) return;
    lastReported = combined;
    const response: PlanetGeometryWorkerResponse = {
      type: 'progress',
      progress: combined * 100,
    };
    worker.postMessage(response);
  });

  try {
    const terrain = geometry.snowyPlanetGeometry.map(serializeGeometry);
    const water = geometry.waterGeometry.map(serializeGeometry);
    const response: PlanetGeometryWorkerResponse = { type: 'complete', terrain, water };
    const transfers = [...terrain, ...water]
      .flatMap((chunk) => chunk.attributes.map((attribute) => attribute.array.buffer));
    worker.postMessage(response, transfers);
  } catch (error) {
    const response: PlanetGeometryWorkerResponse = {
      type: 'error',
      error: error instanceof Error ? error.message : String(error),
    };
    worker.postMessage(response);
  }
};

// BufferGeometry 속성을 Worker 전송용 데이터로 직렬화
function serializeGeometry(geometry: THREE.BufferGeometry): GeometryChunkPayload {
  const attributes: GeometryAttributePayload[] = [];
  for (const name of Object.keys(geometry.attributes)) {
    const attribute = geometry.getAttribute(name);
    if (!(attribute instanceof THREE.BufferAttribute)) continue;
    attributes.push({
      name,
      itemSize: attribute.itemSize,
      normalized: attribute.normalized,
      array: attribute.array as GeometryArray,
    });
  }
  return { attributes };
}
