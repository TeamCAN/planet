// 아이템 슬롯 배치 검증: 실제 지형에서 슬롯이 생성되고 장식 오브젝트와 겹치지 않는지 확인
import * as THREE from 'three';
import Geometry from '@/features/planet/Geometry';
import { planetSettings } from '@/features/planet/constants';
import { createPlanetObjectPlacements } from '@/features/planet/objects/proceduralPlacement';
import { getSnowyPlanetPlacementOptions } from '@/features/planet/objects/snowyPlanetObjectConfig';
import { TerrainSurfaceIndex } from '@/features/planet/terrainSurfaceIndex';
import { getItemPlacementOptions, ITEM_SLOT_COUNT } from '@/features/items/itemPlacementConfig';

// 노드에서 detail 128은 지나치게 느리다. 배치 파이프라인 검증이 목적이라 해상도만 낮춘다.
planetSettings.detail = 32;

const start = Date.now();
const terrain = new Geometry().snowyPlanetGeometry;
console.log(`terrain chunks: ${terrain.length} (${Date.now() - start}ms)`);

const surfaceIndex = new TerrainSurfaceIndex(terrain);
const objects = createPlanetObjectPlacements(terrain, getSnowyPlanetPlacementOptions(), surfaceIndex);
const items = createPlanetObjectPlacements(terrain, getItemPlacementOptions(), surfaceIndex);

console.log(`장식 배치 수   : ${objects.length}`);
console.log(`아이템 후보 수 : ${items.length} (목표 슬롯 ${ITEM_SLOT_COUNT}개)`);

const objectIndices = new Set(objects.map(placement => placement.id.split('-').at(-1)));
const overlap = items.filter(placement => objectIndices.has(placement.id.split('-').at(-1)));
console.log(`격자 중복(장식과 같은 지점): ${overlap.length}`);

const stride = Math.max(1, Math.floor(items.length / ITEM_SLOT_COUNT));
const slots = items.filter((_, index) => index % stride === 0).slice(0, ITEM_SLOT_COUNT);
const slotVectors = slots.map(placement => new THREE.Vector3(...placement.position));
const objectVectors = objects.map(placement => new THREE.Vector3(...placement.position));

let minSlotGap = Infinity;
let minObjectGap = Infinity;
slotVectors.forEach((a, index) => {
  slotVectors.slice(index + 1).forEach(b => {
    minSlotGap = Math.min(minSlotGap, a.distanceTo(b));
  });
  objectVectors.forEach(b => {
    minObjectGap = Math.min(minObjectGap, a.distanceTo(b));
  });
});

console.log(`선택된 슬롯 수    : ${slots.length}`);
console.log(`슬롯 간 최소 거리 : ${minSlotGap.toFixed(2)}`);
console.log(`장식과 최소 거리  : ${minObjectGap.toFixed(2)}`);
