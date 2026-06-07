import * as THREE from 'three';
import { classifyVertexAsSnowable } from './SnowableBiomes';

const ATTR_NAME = 'aSnowable';

// vertex color → aSnowable float attribute (0~1 초기 snow량) 부착
export function attachSnowableAttribute(geo: THREE.BufferGeometry): void {
    if (geo.getAttribute(ATTR_NAME)) return;

    const colorAttr = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
    if (!colorAttr) {
        console.warn('[Snow] attachSnowableAttribute: geometry has no color attribute');
        return;
    }

    const colors = colorAttr.array as Float32Array;
    const count = colorAttr.count;
    const snowable = new Float32Array(count);

    for (let i = 0; i < count; i++) {
        const r = colors[i * 3];
        const g = colors[i * 3 + 1];
        const b = colors[i * 3 + 2];
        snowable[i] = classifyVertexAsSnowable(r, g, b);
    }

    geo.setAttribute(ATTR_NAME, new THREE.BufferAttribute(snowable, 1));
}
