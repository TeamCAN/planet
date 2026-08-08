import { MeshStandardNodeMaterial } from 'three/webgpu';
import type { MeshStandardMaterialParameters } from 'three';
import { createTerrainBiomeColorNode } from '@/features/graphic/shader/tsl/terrainBiomeShader';

export class TerrainBiomeMaterial extends MeshStandardNodeMaterial {
  constructor(params: MeshStandardMaterialParameters = {}) {
    super(params);

    this.colorNode = createTerrainBiomeColorNode();
  }
}
