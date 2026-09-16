import * as THREE from 'three';
import {
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
} from 'three/webgpu';
import {
  createFoliageShader,
  createFoliageShadowVertexNode,
} from '@/features/graphic/shader/tsl/foliageShader';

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
  const material = new MeshBasicNodeMaterial({
    colorWrite: false,
    depthWrite: false,
    depthTest: false,
    alphaMap: texture,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
  });
  material.vertexNode = createFoliageShadowVertexNode();
  return material;
}
