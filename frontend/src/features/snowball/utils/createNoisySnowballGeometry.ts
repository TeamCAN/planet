import * as THREE from 'three';

export function createNoisySnowballGeometry(): THREE.SphereGeometry {
    const geo = new THREE.SphereGeometry(1, 32, 32);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const noise =
            Math.sin(x * 3.3 + y * 7.1) * 0.02 +
            Math.sin(y * 2.7 + z * 8.3) * 0.02 +
            Math.sin(z * 2.1 + x * 10.7) * 0.02;
        pos.setXYZ(i, x * (1 + noise), y * (1 + noise), z * (1 + noise));
    }
    geo.computeVertexNormals();
    return geo;
}
