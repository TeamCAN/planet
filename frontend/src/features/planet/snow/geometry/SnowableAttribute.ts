import * as THREE from 'three';
import { BIOME_ATTRIBUTE, biomeCatalog, type BiomeId } from '@/features/biome';

const ATTR_NAME = 'aSnowable';

// vertex color → aSnowable float attribute (0~1 초기 snow량) 부착
export function attachSnowableAttribute(geo: THREE.BufferGeometry): void {
    if (geo.getAttribute(ATTR_NAME)) return;

    const biomeAttr = geo.getAttribute(BIOME_ATTRIBUTE) as THREE.BufferAttribute | undefined;
    if (!biomeAttr) {
        console.warn(`[Snow] attachSnowableAttribute: geometry has no ${BIOME_ATTRIBUTE} attribute`);
        return;
    }

    const count = biomeAttr.count;
    const snowable = new Float32Array(count);

    for (let i = 0; i < count; i++) {
        snowable[i] = biomeCatalog.get(biomeAttr.getX(i) as BiomeId).snowAmount;
    }

    geo.setAttribute(ATTR_NAME, new THREE.BufferAttribute(snowable, 1));
}
