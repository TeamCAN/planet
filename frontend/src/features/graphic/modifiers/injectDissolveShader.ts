import type { NodeMaterial } from 'three/webgpu';
import { addNodeMaterialEmissive } from '@/features/graphic/materials/nodeMaterialUtils';
import {
  createDissolveShader,
  createDissolveUniforms,
  type DissolveUniforms,
} from '@/features/graphic/shader/tsl/dissolveShader';

export { createDissolveUniforms, type DissolveUniforms };

const shaders = new WeakMap<DissolveUniforms, ReturnType<typeof createDissolveShader>>();

export const injectDissolveShader = (
  material: NodeMaterial,
  uniforms: DissolveUniforms,
): void => {
  let shader = shaders.get(uniforms);
  if (!shader) {
    shader = createDissolveShader(uniforms);
    shaders.set(uniforms, shader);
  }
  material.maskNode = material.maskNode
    ? material.maskNode.and(shader.visibleNode)
    : shader.visibleNode;
  addNodeMaterialEmissive(material, shader.edgeLightNode);
  material.needsUpdate = true;
};
