import * as THREE from 'three';

const TEXTURE_SIZE = 64;
let sharedWatercolorLeafTexture: THREE.DataTexture | undefined;

export function getWatercolorLeafTexture() {
  if (sharedWatercolorLeafTexture) return sharedWatercolorLeafTexture;
  const data = new Uint8Array(TEXTURE_SIZE * TEXTURE_SIZE * 4);

  for (let y = 0; y < TEXTURE_SIZE; y += 1) {
    for (let x = 0; x < TEXTURE_SIZE; x += 1) {
      const nx = (x + 0.5) / TEXTURE_SIZE * 2 - 1;
      const ny = (y + 0.5) / TEXTURE_SIZE * 2 - 1;
      const angle = Math.atan2(ny, nx);
      const radius = Math.hypot(nx, ny);
      const irregularEdge = 0.86
        + Math.sin(angle * 3 + 0.7) * 0.045
        + Math.sin(angle * 5 - 1.3) * 0.025
        + Math.sin(angle * 7 + 2.1) * 0.015;
      const signedDistance = irregularEdge - radius;
      const edgeAlpha = THREE.MathUtils.smoothstep(signedDistance, -0.045, 0.04);
      const wash = 0.9
        + Math.sin(nx * 5.7 + ny * 2.9) * 0.035
        + Math.sin(nx * 2.1 - ny * 6.3) * 0.025;
      const alpha = Math.round(THREE.MathUtils.clamp(edgeAlpha * wash, 0, 1) * 255);
      const offset = (y * TEXTURE_SIZE + x) * 4;
      data[offset] = alpha;
      data[offset + 1] = alpha;
      data[offset + 2] = alpha;
      data[offset + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(
    data,
    TEXTURE_SIZE,
    TEXTURE_SIZE,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  sharedWatercolorLeafTexture = texture;
  return sharedWatercolorLeafTexture;
}
