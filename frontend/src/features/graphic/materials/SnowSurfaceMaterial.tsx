import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Vector3,
  type ColorRepresentation,
  type MeshStandardMaterialParameters,
  type Texture,
} from 'three';
import {
  createSnowSurfaceShader,
  MAX_IMPACT_CLUSTERS,
} from '@/features/graphic/shader/tsl/snowSurfaceShader';
import {
  getSnowImpactHillClusters,
  getSnowImpactHillClusterWorldPosition,
  type SnowImpactHill,
} from '@/features/planet/snow/impact/SnowImpactHillStore';

export interface SnowSurfaceMaterialParams extends MeshStandardMaterialParameters {
  snowColor?: ColorRepresentation;
  snowTexture?: Texture;
  snowTextureScale?: number;
  maxSnowHeight?: number;
  carveDepth?: number;
  impactHeightAttribute?: boolean;
}

export class SnowSurfaceMaterial extends MeshStandardNodeMaterial {
  readonly snowColorNode;
  private readonly impactHillCountNode;
  private readonly impactHillCenterRadiusValues;
  private readonly impactHillParamsValues;
  private readonly impactClusterCenter = new Vector3();

  constructor(params: SnowSurfaceMaterialParams = {}) {
    const {
      snowColor,
      snowTexture,
      snowTextureScale,
      maxSnowHeight,
      carveDepth,
      impactHeightAttribute,
      ...rest
    } = params;
    super(rest);

    const shader = createSnowSurfaceShader({
      snowColor,
      snowTexture,
      snowTextureScale,
      maxSnowHeight,
      carveDepth,
      impactHeightAttribute,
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

  setImpactHills(hills: ReadonlyArray<SnowImpactHill>): void {
    let clusterIndex = 0;
    for (let hillIndex = hills.length - 1; hillIndex >= 0 && clusterIndex < MAX_IMPACT_CLUSTERS; hillIndex -= 1) {
      const hill = hills[hillIndex];
      for (const cluster of getSnowImpactHillClusters(hill)) {
        if (clusterIndex >= MAX_IMPACT_CLUSTERS) break;
        const center = getSnowImpactHillClusterWorldPosition(hill, cluster, this.impactClusterCenter);
        const offset = clusterIndex * 4;
        this.impactHillCenterRadiusValues[offset] = center.x;
        this.impactHillCenterRadiusValues[offset + 1] = center.y;
        this.impactHillCenterRadiusValues[offset + 2] = center.z;
        this.impactHillCenterRadiusValues[offset + 3] = cluster.radiusX;
        this.impactHillParamsValues[offset] = cluster.height;
        this.impactHillParamsValues[offset + 1] = 0;
        this.impactHillParamsValues[offset + 2] = cluster.radiusY;
        this.impactHillParamsValues[offset + 3] = cluster.rotation;
        clusterIndex += 1;
      }
    }
    this.impactHillCountNode.value = clusterIndex;
  }
}
