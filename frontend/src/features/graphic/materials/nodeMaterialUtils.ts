import type { NodeMaterial } from 'three/webgpu';
import type Node from 'three/src/nodes/core/Node.js';
import { materialEmissive } from 'three/tsl';

type EmissiveNodeMaterial = NodeMaterial & { emissiveNode: Node | null };

export function addNodeMaterialEmissive(material: NodeMaterial, node: Node): boolean {
  if (!('emissiveNode' in material)) return false;

  const emissiveMaterial = material as EmissiveNodeMaterial;
  emissiveMaterial.emissiveNode = (emissiveMaterial.emissiveNode ?? materialEmissive).add(node);
  return true;
}
