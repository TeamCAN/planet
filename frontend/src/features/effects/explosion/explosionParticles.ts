import * as THREE from 'three';

export const SMOKE_PARTICLES = 14;
export const FIRE_PARTICLES = 9;
export const SPARK_PARTICLES = 24;

/** Brief ignition, then shrink to zero; never leave full-sized transparent smoke. */
export function explosionEnvelope(age: number, delay: number, lifetime: number): number {
  const t = (age - delay) / lifetime;
  if (t <= 0 || t >= 1) return 0;
  return Math.min(1, t / .09) * Math.pow(1 - Math.max(0, (t - .09) / .91), .85);
}

// Immutable templates avoid random numbers and particle allocations in the frame loop.
export const EXPLOSION_PARTICLES = Array.from({ length: SPARK_PARTICLES }, (_, i) => {
  const angle = i * 2.399963229728653;
  const height = .12 + ((i * 7 % 19) / 19) * .88;
  const radius = Math.sqrt(1 - height * height);
  return {
    direction: new THREE.Vector3(Math.cos(angle) * radius, height, Math.sin(angle) * radius),
    size: .7 + (i * 13 % 17) / 17 * .65,
    speed: .75 + (i * 11 % 13) / 13 * .8,
    spin: (i % 2 ? 1 : -1) * (1.2 + i * .19),
    delay: (i % 4) * .014,
  };
});

/** Baked face shading keeps charcoal facets visible even without scene lights. */
export function createExplosionRockGeometry() {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const warp = 1 + .13 * Math.sin(x * 17 + y * 11 + z * 7);
    positions.setXYZ(i, x * warp, y * warp, z * warp);
  }
  geometry.computeVertexNormals();
  const colors = new Float32Array(positions.count * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const normal = new THREE.Vector3(), edge = new THREE.Vector3();
  const color = new THREE.Color();
  for (let i = 0; i < positions.count; i += 3) {
    a.fromBufferAttribute(positions, i); b.fromBufferAttribute(positions, i + 1); c.fromBufferAttribute(positions, i + 2);
    normal.subVectors(b, a).cross(edge.subVectors(c, a)).normalize();
    const shade = .5 + .5 * normal.dot(edge.set(-.4, .8, .5).normalize());
    color.setRGB(.009 + shade * .018, .011 + shade * .021, .021 + shade * .032);
    for (let j = 0; j < 3; j++) color.toArray(colors, (i + j) * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  return geometry;
}
