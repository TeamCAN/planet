import type { NodeMaterial } from 'three/webgpu';
import { addNodeMaterialEmissive } from '@/features/graphic/materials/nodeMaterialUtils';
import { createPlanetLightBounceNode } from '@/features/graphic/shader/tsl/planetLightBounceShader';

const injectedMaterials = new WeakSet<NodeMaterial>();

export const injectPlanetShader = (material: NodeMaterial): boolean => {
  if (injectedMaterials.has(material)) return true;

  if (!addNodeMaterialEmissive(material, createPlanetLightBounceNode())) return false;
  injectedMaterials.add(material);
  material.needsUpdate = true;

  return true;
};
