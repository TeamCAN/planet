/// <reference lib="webworker" />

import * as THREE from 'three';
import Geometry from './Geometry';
import type { PlanetBounceMapData } from './planetBounceMapData';
import {
  buildPlanetColliderTiles,
  type PlanetColliderTile,
} from './planetColliderGeometry';
import {
  createPlanetObjectPlacements,
  getPlanetPlacementCacheKey,
  type PlanetObjectPlacement,
} from './objects/proceduralPlacement';
import { getSnowyPlanetPlacementOptions } from './objects/snowyPlanetObjectConfig';
import {
  readCachedPlanetGeometry,
  writeCachedPlanetGeometry,
} from './planetGeometryCache';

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
  | { type: 'progress'; progress: number; stage: 'checking-cache' | 'generating' }
  | {
      type: 'complete';
      source: 'cache' | 'generated';
      terrain: GeometryChunkPayload[];
      water: GeometryChunkPayload[];
      bounceMap: PlanetBounceMapData;
      colliderTiles: PlanetColliderTile[];
      placementCacheKey: string;
      placements: PlanetObjectPlacement[];
    }
  | { type: 'error'; error: string };

export type PlanetGeometryCompleteResponse = Extract<
  PlanetGeometryWorkerResponse,
  { type: 'complete' }
>;

const worker = self as unknown as DedicatedWorkerGlobalScope;

worker.onmessage = () => {
  void buildPlanetGeometry();
};

async function buildPlanetGeometry(): Promise<void> {
  worker.postMessage({
    type: 'progress',
    progress: 0,
    stage: 'checking-cache',
  } satisfies PlanetGeometryWorkerResponse);
  const cached = await readCachedPlanetGeometry();
  if (cached) {
    postCompleteResponse(cached, 'cache');
    return;
  }

  let lastReported = -1;
  const geometry = new Geometry((kind, progress) => {
    const combined = kind === 'terrain' ? progress * 0.9 : 0.9 + progress * 0.1;
    if (combined - lastReported < 0.005 && combined < 1) return;
    lastReported = combined;
    const response: PlanetGeometryWorkerResponse = {
      type: 'progress',
      progress: combined * 90,
      stage: 'generating',
    };
    worker.postMessage(response);
  });

  try {
    const terrainGeometry = geometry.snowyPlanetGeometry;
    const placementOptions = getSnowyPlanetPlacementOptions();
    let nextTileId = 0;
    const colliderTiles = terrainGeometry.flatMap((terrainChunk) => {
      const tiles = buildPlanetColliderTiles(terrainChunk, nextTileId);
      nextTileId += tiles.length;
      return tiles;
    });
    const placements = createPlanetObjectPlacements(terrainGeometry, placementOptions);
    const terrain = terrainGeometry.map(serializeGeometry);
    const water = geometry.waterGeometry.map(serializeGeometry);
    const bounceMap = geometry.planetBounceMapData;
    const response: PlanetGeometryCompleteResponse = {
      type: 'complete',
      source: 'generated',
      terrain,
      water,
      bounceMap,
      colliderTiles,
      placementCacheKey: getPlanetPlacementCacheKey(placementOptions),
      placements,
    };
    await writeCachedPlanetGeometry(response);
    postCompleteResponse(response, 'generated');
  } catch (error) {
    const response: PlanetGeometryWorkerResponse = {
      type: 'error',
      error: error instanceof Error ? error.message : String(error),
    };
    worker.postMessage(response);
  }
}

function postCompleteResponse(
  response: PlanetGeometryCompleteResponse,
  source: PlanetGeometryCompleteResponse['source'],
): void {
  const transfers = [...response.terrain, ...response.water]
    .flatMap((chunk) => chunk.attributes.map((attribute) => attribute.array.buffer));
  transfers.push(...response.bounceMap.faces.map((face) => face.buffer));
  transfers.push(...response.colliderTiles.flatMap((collider) => [
    collider.vertices.buffer,
    collider.indices.buffer,
  ]));
  worker.postMessage({ ...response, source }, transfers);
}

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
