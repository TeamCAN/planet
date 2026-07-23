import * as THREE from 'three';

// Builds a unit-radius sphere with per-vertex sine noise displacement so the
// snowball mesh looks lumpy/irregular instead of a perfectly smooth sphere.
export function createNoisySnowballGeometry(): THREE.SphereGeometry {
    const geo = new THREE.SphereGeometry(1, 32, 32);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        // Layered sine waves along different axis pairs produce pseudo-random noise
        const noise =
            Math.sin(x * 3.3 + y * 7.1) * 0.02 +
            Math.sin(y * 2.7 + z * 8.3) * 0.02 +
            Math.sin(z * 2.1 + x * 10.7) * 0.02;
        pos.setXYZ(i, x * (1 + noise), y * (1 + noise), z * (1 + noise));
    }
    // Recompute normals so lighting reflects the displaced surface
    geo.computeVertexNormals();
    return geo;
}
