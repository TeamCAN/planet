import * as THREE from 'three';
import { uniform } from 'three/tsl';

// Shared TSL uniforms keep every foliage material and the wind ribbons on the
// same air mass without updating each material separately every frame.
export const windUniforms = {
  direction: uniform(new THREE.Vector3(1, 0.08, 0.38).normalize()),
  strength: uniform(0),
  gust: uniform(0),
  visualStrength: uniform(0),
};
