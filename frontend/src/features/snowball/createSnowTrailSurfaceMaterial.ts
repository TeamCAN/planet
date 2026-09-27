import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, normalViewGeometry, smoothstep, uniform } from 'three/tsl';
import { Color, FrontSide, type Texture } from 'three';
import { snowGlobePalette } from '@/features/graphic/visualPalette';

export function createSnowTrailSurfaceMaterial(map: Texture, lifetime: number, fadeSeconds: number) {
    const time = uniform(0);
    const material = new MeshStandardNodeMaterial({
        color: new Color(snowGlobePalette.snow).multiplyScalar(1), map, vertexColors: true,
        roughness: 0.96, metalness: 0,
        transparent: true, opacity: 0.78, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        side: FrontSide,
    });
    // The clipped ribbon already follows Geometry's triangles. Its height and
    // lighting come from that mesh alone, independent of the snow depth field.
    material.normalNode = normalViewGeometry;
    const born = attribute('aTrailBorn', 'float').toVarying();
    material.opacityNode = smoothstep(0, fadeSeconds, born.add(lifetime).sub(time)).mul(0.78);
    return { material, time };
}
