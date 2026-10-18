import type Node from 'three/src/nodes/core/Node.js';
import { mrt, vec4 } from 'three/tsl';

export const CLOUD_MASK_OUTPUT = 'cloudMask';

export function createCloudMaskMRT(opacityNode: Node) {
  return mrt({
    // Three.js는 추가 MRT attachment에 opaque blending을 사용한다.
    // 따라서 알파 채널에 의존하지 않고 샘플할 R 채널에 구름 알파를 직접 기록한다.
    [CLOUD_MASK_OUTPUT]: vec4(opacityNode, 0, 0, 1),
  });
}
