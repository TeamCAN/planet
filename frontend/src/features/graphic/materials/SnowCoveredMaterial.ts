import { MeshStandardNodeMaterial } from 'three/webgpu';
import type { MeshStandardMaterialParameters } from 'three';
import {
  createSnowCoveredVertexColorNode,
  type SnowCoverageShaderParams,
} from '@/features/graphic/shader/tsl/snowCoverageShader';

export interface SnowCoveredMaterialParams extends MeshStandardMaterialParameters {
  readonly snowCoverage: SnowCoverageShaderParams;
}

export class SnowCoveredNodeMaterial extends MeshStandardNodeMaterial {
  constructor({ snowCoverage, ...params }: SnowCoveredMaterialParams) {
    super({ ...params, vertexColors: false });
    this.colorNode = createSnowCoveredVertexColorNode(snowCoverage);
  }
}
