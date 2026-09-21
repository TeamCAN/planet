import assert from 'node:assert/strict';
import * as THREE from 'three';
import { snowShellSettings } from '@/features/planet/snow/config/constants';
import type { SnowDepthProjection, SnowTrailEvent } from '@/features/planet/snow/depth/snowDepthBackend';
import {
  mergePixelBounds,
  packSnowDepthBytes,
  projectSnowTrail,
  stampProjectedTrail,
  unpackSnowDepthByte,
} from '@/features/planet/snow/depth/snowDepthMath';

const textureSize = 32;
const projection: SnowDepthProjection = {
  center: new THREE.Vector3(),
  right: new THREE.Vector3(1, 0, 0),
  up: new THREE.Vector3(0, 1, 0),
  viewProjection: new THREE.Matrix4(),
};
const event: SnowTrailEvent = {
  fromWorld: new THREE.Vector3(-0.25, 0, 0),
  toWorld: new THREE.Vector3(0.25, 0, 0),
  radius: 0.2,
  hardness: 0.5,
};
const projected = projectSnowTrail(event, projection, textureSize, 1);
assert(projected, '화면 내부 trail이 투영되어야 함');

const cpuDepth = new Uint8Array(textureSize * textureSize);
cpuDepth.fill(255);
stampProjectedTrail(cpuDepth, textureSize, projected);
assert.equal(cpuDepth[16 * textureSize + 16], 0, 'trail 중심은 완전히 깎여야 함');
assert.equal(cpuDepth[0], 255, 'dirty 영역 밖의 눈은 유지되어야 함');

const packed = new Uint32Array(Math.ceil(cpuDepth.length / 4));
packSnowDepthBytes(cpuDepth, packed);
for (let index = 0; index < cpuDepth.length; index += 1) {
  assert.equal(
    unpackSnowDepthByte(packed, index),
    cpuDepth[index],
    `압축 depth가 원본과 일치해야 함: ${index}`,
  );
}

const outsideEvent: SnowTrailEvent = {
  ...event,
  fromWorld: new THREE.Vector3(4, 4, 0),
  toWorld: new THREE.Vector3(5, 4, 0),
};
assert.equal(
  projectSnowTrail(outsideEvent, projection, textureSize, 1),
  null,
  '화면 밖 trail은 dispatch 대상에서 제외되어야 함',
);

assert.deepEqual(
  mergePixelBounds(
    { xMin: 4, xMax: 8, yMin: 3, yMax: 9 },
    { xMin: 2, xMax: 6, yMin: 5, yMax: 12 },
  ),
  { xMin: 2, xMax: 8, yMin: 3, yMax: 12 },
  '여러 trail의 dirty 영역을 하나의 합집합으로 병합해야 함',
);

console.log('[SnowDepthCompute] CPU 기준 brush·packing 테스트 통과');

// A broad feather forms a real groove while min-composition prevents repeated
// stamps from digging progressively deeper at intersections.
const groove = projectSnowTrail({ ...event, radius: 0.5, hardness: 0.3 }, projection, textureSize, 1);
assert(groove);
const grooveDepth = new Uint8Array(textureSize * textureSize).fill(255);
stampProjectedTrail(grooveDepth, textureSize, groove);
const once = grooveDepth.slice();
stampProjectedTrail(grooveDepth, textureSize, groove);
assert.deepEqual(grooveDepth, once, 'Repeated passes must not deepen the groove');
assert(grooveDepth.some(value => value > 0 && value < 255), 'Groove walls must have intermediate heights');
const heightAt = (depth: number) => snowShellSettings.packedSnowHeight
  + (snowShellSettings.maxSnowHeight - snowShellSettings.packedSnowHeight) * depth / 255;
assert(heightAt(0) > 0, 'The compacted floor must remain above the terrain');
assert(heightAt(0) < heightAt(128) && heightAt(128) < heightAt(255));
assert.equal(heightAt(grooveDepth[0]), snowShellSettings.maxSnowHeight, 'Untouched snow stays at full height');
console.log('[SnowGroove] compacted floor, soft walls and repeat-stamp checks passed');
