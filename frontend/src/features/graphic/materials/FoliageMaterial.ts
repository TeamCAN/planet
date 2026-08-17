import * as THREE from 'three';
import {
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
} from 'three/webgpu';
import { createFoliageShader } from '@/features/graphic/shader/tsl/foliageShader';

export class FoliageNodeMaterial extends MeshStandardNodeMaterial {
  constructor(
    texture: THREE.Texture,
    scale: number,
    snowCoverage = 0.68,
  ) {
    super({
      color: 0xffffff,
      roughness: 1,
      metalness: 0,
      vertexColors: false,
      alphaMap: texture,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
    });

    const shader = createFoliageShader(scale, snowCoverage);
    this.vertexNode = shader.vertexNode;
    this.colorNode = shader.colorNode;
  }
}

export function createFoliageShadowMaterial(texture: THREE.Texture) {
  return new MeshBasicNodeMaterial({
    colorWrite: false,
    depthWrite: false,
    depthTest: false,
    alphaMap: texture,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
  });
}
