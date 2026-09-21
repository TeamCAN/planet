import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, mix, normalFlat, normalViewGeometry, positionLocal } from 'three/tsl';
import { DoubleSide, type Texture } from 'three';
import { createSnowTrailDepthNode } from '@/features/graphic/shader/tsl/snowTrailDepth';
import { snowShellSettings } from '@/features/planet/snow/config/constants';
import { snowGlobePalette } from '@/features/graphic/visualPalette';

export function createSnowTrailSurfaceMaterial(map: Texture) {
    const material = new MeshStandardNodeMaterial({
        color: snowGlobePalette.snow, map, vertexColors: true,
        roughness: 0.96, metalness: 0,
        transparent: true, opacity: 0.78, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        side: DoubleSide, forceSinglePass: true,
    });
    const depth = createSnowTrailDepthNode();
    const height = mix(snowShellSettings.packedSnowHeight,
        snowShellSettings.maxSnowHeight, depth)
        .mul(attribute('aSnowable', 'float'));
    // Same depth texture as the snow shell: no extra target, pass or terrain rebuild.
    material.positionNode = positionLocal.add(positionLocal.normalize().mul(height));
    material.normalNode = mix(normalViewGeometry, normalFlat,
        depth.oneMinus().mul(0.8).toVarying()).normalize();
    return material;
}
