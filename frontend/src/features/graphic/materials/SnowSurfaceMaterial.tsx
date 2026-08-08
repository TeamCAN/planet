import { MeshStandardNodeMaterial } from 'three/webgpu';
import { type ColorRepresentation, type MeshStandardMaterialParameters } from 'three';
import { createSnowSurfaceShader } from '@/features/graphic/shader/tsl/snowSurfaceShader';

export interface SnowSurfaceMaterialParams extends MeshStandardMaterialParameters {
  snowColor?: ColorRepresentation;
  maxSnowHeight?: number;
  carveDepth?: number;
}

export class SnowSurfaceMaterial extends MeshStandardNodeMaterial {
  readonly snowColorNode;

  constructor(params: SnowSurfaceMaterialParams = {}) {
    const { snowColor, maxSnowHeight, carveDepth, ...rest } = params;
    super(rest);

    const shader = createSnowSurfaceShader({ snowColor, maxSnowHeight, carveDepth });
    this.snowColorNode = shader.colorNode;
    this.positionNode = shader.positionNode;
    this.maskNode = shader.maskNode;
    this.colorNode = shader.colorNode;
    this.depthFunc = 2;
  }

  get snowColor() {
    return this.snowColorNode.value;
  }
}
