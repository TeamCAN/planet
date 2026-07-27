import * as THREE from 'three';
import toonLightingShader from '@/features/graphic/shader/glsl/toonLighting.glsl?raw';
import { toonUniforms } from './toonUniforms';

const injectedMaterials = new WeakSet<THREE.Material>();

export function injectToonLightingShader(material: THREE.Material) {
  if (injectedMaterials.has(material)) return;
  if (!(material instanceof THREE.MeshStandardMaterial)) return;

  injectedMaterials.add(material);
  const previous = material.onBeforeCompile;
  const previousCacheKey = material.customProgramCacheKey.bind(material);

  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    shader.uniforms.uToonEnabled = toonUniforms.enabled;
    shader.uniforms.uToonBands = toonUniforms.bands;
    shader.uniforms.uToonSoftness = toonUniforms.softness;

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_pars_begin>', `#include <lights_pars_begin>\n${toonLightingShader}`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\napplyToonLighting(reflectedLight);');
  };

  material.customProgramCacheKey = () => `${previousCacheKey()}|toon-lighting-v2`;
  material.needsUpdate = true;
}
