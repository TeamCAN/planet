import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  MathUtils,
  type ColorRepresentation,
  type MeshStandardMaterialParameters,
  type Texture,
} from 'three';
import {
  createSnowSurfaceShader,
  MAX_IMPACT_HILLS,
} from '@/features/graphic/shader/tsl/snowSurfaceShader';

export interface SnowSurfaceMaterialParams extends MeshStandardMaterialParameters {
  snowColor?: ColorRepresentation;
  snowTexture?: Texture;
  snowTextureScale?: number;
  maxSnowHeight?: number;
  packedSnowHeight?: number;
}

export class SnowSurfaceMaterial extends MeshStandardNodeMaterial {
  readonly snowColorNode;
  private readonly impactHillCountNode;
  private readonly impactHillCenterRadiusValues;
  private readonly impactHillParamsValues;

  constructor(params: SnowSurfaceMaterialParams = {}) {
    const { snowColor, snowTexture, snowTextureScale, maxSnowHeight, packedSnowHeight, ...rest } = params;
    super(rest);

    const shader = createSnowSurfaceShader({
      snowColor,
      snowTexture,
      snowTextureScale,
      maxSnowHeight,
      packedSnowHeight,
    });
    this.snowColorNode = shader.snowColorNode;
    this.impactHillCountNode = shader.impactHillCountNode;
    this.impactHillCenterRadiusValues = shader.impactHillCenterRadiusValues;
    this.impactHillParamsValues = shader.impactHillParamsValues;
    this.positionNode = shader.positionNode;
    this.normalNode = shader.normalNode;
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
    const count = Math.min(hills.length, MAX_IMPACT_HILLS);
    this.impactHillCountNode.value = count;
    for (let index = 0; index < count; index += 1) {
      const hill = hills[index];
      const offset = index * 4;
      this.impactHillCenterRadiusValues[offset] = hill.position.x;
      this.impactHillCenterRadiusValues[offset + 1] = hill.position.y;
      this.impactHillCenterRadiusValues[offset + 2] = hill.position.z;
      this.impactHillCenterRadiusValues[offset + 3] = hill.radius;
      const colorIntensity = MathUtils.clamp(hill.height / 4.6 - 0.5, 0, 1);
      this.impactHillParamsValues[offset] = hill.height;
      this.impactHillParamsValues[offset + 1] = colorIntensity;
      this.impactHillParamsValues[offset + 2] = hill.thickness;
      this.impactHillParamsValues[offset + 3] = 0;
    }
  }
}
