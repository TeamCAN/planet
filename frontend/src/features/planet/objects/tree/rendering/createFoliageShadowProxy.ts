import * as THREE from 'three';

const SHADOW_LEAF_STRIDE = 4;
const SHADOW_LEAF_SCALE = 1.55;

export function createFoliageShadowGeometry(source: THREE.BufferGeometry) {
  const sourcePositions = source.getAttribute('position');
  const sourceCorners = source.getAttribute('leafCorner');
  const sourceNormals = source.getAttribute('normal');
  const sourceUvs = source.getAttribute('uv');
  const sourceLeafCount = Math.floor(sourcePositions.count / 4);
  const shadowLeafCount = Math.ceil(sourceLeafCount / SHADOW_LEAF_STRIDE);
  const positions = new Float32Array(shadowLeafCount * 4 * 3);
  const normals = new Float32Array(shadowLeafCount * 4 * 3);
  const uvs = new Float32Array(shadowLeafCount * 4 * 2);
  const indices = new Uint32Array(shadowLeafCount * 6);
  const center = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const right = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const planeUp = new THREE.Vector3();

  for (let shadowLeafIndex = 0; shadowLeafIndex < shadowLeafCount; shadowLeafIndex += 1) {
    const leafIndex = shadowLeafIndex * SHADOW_LEAF_STRIDE;
    const azimuth = (leafIndex * 2.3999632297) % (Math.PI * 2);
    const tilt = Math.sin(leafIndex * 12.9898) * 0.22;
    right.set(Math.cos(azimuth), 0, Math.sin(azimuth));
    forward.set(-Math.sin(azimuth), 0, Math.cos(azimuth));
    planeUp.copy(forward).multiplyScalar(Math.cos(tilt));
    planeUp.y = Math.sin(tilt);

    for (let cornerIndex = 0; cornerIndex < 4; cornerIndex += 1) {
      const sourceIndex = leafIndex * 4 + cornerIndex;
      const targetIndex = shadowLeafIndex * 4 + cornerIndex;
      center.fromBufferAttribute(sourcePositions, sourceIndex)
        .addScaledVector(
          right,
          sourceCorners.getX(sourceIndex) * SHADOW_LEAF_SCALE,
        )
        .addScaledVector(
          planeUp,
          sourceCorners.getY(sourceIndex) * SHADOW_LEAF_SCALE,
        );
      normal.fromBufferAttribute(sourceNormals, sourceIndex);
      positions[targetIndex * 3] = center.x;
      positions[targetIndex * 3 + 1] = center.y;
      positions[targetIndex * 3 + 2] = center.z;
      normals[targetIndex * 3] = normal.x;
      normals[targetIndex * 3 + 1] = normal.y;
      normals[targetIndex * 3 + 2] = normal.z;
      uvs[targetIndex * 2] = sourceUvs.getX(sourceIndex);
      uvs[targetIndex * 2 + 1] = sourceUvs.getY(sourceIndex);
    }

    const vertexOffset = shadowLeafIndex * 4;
    const indexOffset = shadowLeafIndex * 6;
    indices.set([
      vertexOffset,
      vertexOffset + 1,
      vertexOffset + 2,
      vertexOffset,
      vertexOffset + 2,
      vertexOffset + 3,
    ], indexOffset);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}
