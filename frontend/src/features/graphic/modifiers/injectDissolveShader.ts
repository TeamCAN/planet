import type { NodeMaterial } from 'three/webgpu';
import { addNodeMaterialEmissive } from '@/features/graphic/materials/nodeMaterialUtils';
import {
  createDissolveShader,
  createDissolveUniforms,
  type DissolveUniforms,
} from '@/features/graphic/shader/tsl/dissolveShader';

export { createDissolveUniforms, type DissolveUniforms };

export const injectDissolveShader = (
  material: NodeMaterial,
  uniforms: DissolveUniforms,
): void => {
  const shader = createDissolveShader(uniforms);
  material.maskNode = material.maskNode
    ? material.maskNode.and(shader.visibleNode)
    : shader.visibleNode;
  addNodeMaterialEmissive(material, shader.edgeLightNode);
  material.needsUpdate = true;
};
