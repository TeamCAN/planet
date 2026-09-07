import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  MathUtils,
  type ColorRepresentation,
  type MeshStandardMaterialParameters,
  type Texture,
} from 'three';
import { createSnowSurfaceShader } from '@/features/graphic/shader/tsl/snowSurfaceShader';

export interface SnowSurfaceMaterialParams extends MeshStandardMaterialParameters {
  snowColor?: ColorRepresentation;
  snowTexture?: Texture;
  snowTextureScale?: number;
  maxSnowHeight?: number;
  carveDepth?: number;
}

export class SnowSurfaceMaterial extends MeshStandardNodeMaterial {
  readonly snowColorNode;
  private readonly impactHillCountNode;
  private readonly impactHillCenterRadiusValues;
  private readonly impactHillParamsValues;

  constructor(params: SnowSurfaceMaterialParams = {}) {
    const { snowColor, snowTexture, snowTextureScale, maxSnowHeight, carveDepth, ...rest } = params;
    super(rest);

    const shader = createSnowSurfaceShader({
      snowColor,
      snowTexture,
      snowTextureScale,
      maxSnowHeight,
      carveDepth,
    });
    this.snowColorNode = shader.snowColorNode;
    this.impactHillCountNode = shader.impactHillCountNode;
    this.impactHillCenterRadiusValues = shader.impactHillCenterRadiusValues;
    this.impactHillParamsValues = shader.impactHillParamsValues;
    this.positionNode = shader.positionNode;
    this.maskNode = shader.maskNode;
    this.colorNode = shader.colorNode;
    this.depthFunc = 2;
  }

  get snowColor() {
    return this.snowColorNode.value;
  }

  setImpactHills(hills: ReadonlyArray<{
    position: { x: number; y: number; z: number };
    radius: number;
    height: number;
    thickness: number;
    color: string;
  }>): void {
    const count = Math.min(hills.length, this.impactHillCenterRadiusValues.length);
    this.impactHillCountNode.value = count;
    for (let index = 0; index < count; index += 1) {
      const hill = hills[index];
      this.impactHillCenterRadiusValues[index].set(
        hill.position.x,
        hill.position.y,
        hill.position.z,
        hill.radius,
      );
      const colorIntensity = MathUtils.clamp(hill.height / 4.6 - 0.5, 0, 1);
      this.impactHillParamsValues[index].set(
        hill.height,
        colorIntensity,
        hill.thickness,
        0,
      );
    }
  }
}
