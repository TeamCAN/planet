import { MRTNode, Node, type NodeBuilder } from 'three/webgpu';
import { output, vec4 } from 'three/tsl';

export const CLOUD_MASK_OUTPUT = 'cloudMask';

class CloudMaskMRTNode extends MRTNode {
  override setup(builder: NodeBuilder) {
    // Reflection/transmission targets have no cloudMask attachment. Three r182
    // still uses material.mrtNode there, and matching only cloudMask produces an
    // empty OutputType. Preserve normal color output for these auxiliary passes.
    // In the scene MRT, Three merges outputNodes with the pass's output mapping.
    const textures = builder.renderer.getRenderTarget()?.textures ?? [];
    this.members = textures.map((texture, index) =>
      vec4(this.outputNodes[texture.name] ?? (index === 0 ? output : vec4(0))),
    );
    return Node.prototype.setup.call(this, builder);
  }
}

export function createCloudMaskMRT(opacityNode: Node) {
  return new CloudMaskMRTNode({
    // Three.js는 추가 MRT attachment에 opaque blending을 사용한다.
    // 따라서 알파 채널에 의존하지 않고 샘플할 R 채널에 구름 알파를 직접 기록한다.
    [CLOUD_MASK_OUTPUT]: vec4(opacityNode, 0, 0, 1),
  });
}
