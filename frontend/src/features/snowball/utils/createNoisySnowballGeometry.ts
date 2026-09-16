import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export function createNoisySnowballGeometry(): THREE.BufferGeometry {
    const sphere = new THREE.SphereGeometry(1, 32, 32);

    // 구면 UV 경계의 중복 정점 병합을 위해 사용하지 않는 속성 제거
    sphere.deleteAttribute('uv');
    sphere.deleteAttribute('normal');
    const geometry = mergeVertices(sphere);
    sphere.dispose();

    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
        const noise =
            Math.sin(x * 3.3 + y * 7.1) * 0.01 +
            Math.sin(y * 2.7 + z * 8.3) * 0.01 +
            Math.sin(z * 2.1 + x * 10.7) * 0.01;
        position.setXYZ(i, x * (1 + noise), y * (1 + noise), z * (1 + noise));
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();

    return geometry;
}

let sharedNoisySnowballGeometry: THREE.BufferGeometry | null = null;

export function getSharedNoisySnowballGeometry(): THREE.BufferGeometry {
    sharedNoisySnowballGeometry ??= createNoisySnowballGeometry();
    return sharedNoisySnowballGeometry;
}
