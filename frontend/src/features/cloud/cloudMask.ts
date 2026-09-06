import type Node from 'three/src/nodes/core/Node.js';
import { mrt, vec4 } from 'three/tsl';

export const CLOUD_MASK_OUTPUT = 'cloudMask';

export function createCloudMaskMRT(opacityNode: Node) {
  return mrt({
    [CLOUD_MASK_OUTPUT]: vec4(1, 1, 1, opacityNode),
  });
}
