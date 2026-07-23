import * as THREE from 'three';
import dissolveShader from '@/features/graphic/shader/glsl/dissolve.glsl?raw';

export type DissolveUniforms = {
  uProgress: { value: number };
  uFreq: { value: number };
  uEdge: { value: number };
  uEdgeColor: { value: THREE.Color };
  uEdgeIntensity: { value: number };
};

// Builds the uniform set used by the dissolve shader, applying defaults for
// any values not provided in overrides.
export const createDissolveUniforms = (overrides?: Partial<{
  progress: number;
  freq: number;
  edge: number;
  edgeColor: THREE.ColorRepresentation;
  edgeIntensity: number;
}>): DissolveUniforms => ({
  uProgress: { value: overrides?.progress ?? 1.0 },
  uFreq: { value: overrides?.freq ?? 4.0 },
  uEdge: { value: overrides?.edge ?? 0.1 },
  uEdgeColor: { value: new THREE.Color(overrides?.edgeColor ?? '#7cf3ff') },
  uEdgeIntensity: { value: overrides?.edgeIntensity ?? 2.0 },
});

// Extracts a tagged block (delimited by `// ---TAG---` markers) from the raw
// dissolve shader source, used to splice custom GLSL into the built-in chunks.
const getSection = (tag: string): string => {
  const startTag = `// ---${tag}---`;
  const startIdx = dissolveShader.indexOf(startTag);
  if (startIdx === -1) return '';
  const contentStart = startIdx + startTag.length;
  const nextTag = dissolveShader.indexOf('// ---', contentStart);
  const contentEnd = nextTag === -1 ? dissolveShader.length : nextTag;
  return dissolveShader.substring(contentStart, contentEnd).trim();
};

// Patches a material's onBeforeCompile to wire up dissolve uniforms and splice
// the dissolve GLSL sections into its vertex/fragment shaders, without
// clobbering any previously chained onBeforeCompile callback.
export const injectDissolveShader = (
  material: THREE.Material,
  uniforms: DissolveUniforms,
) => {
  const previous = material.onBeforeCompile;

  material.onBeforeCompile = (shader, renderer) => {
    // Preserve any shader injection already registered on this material.
    if (previous) previous(shader, renderer);

    shader.uniforms.uProgress = uniforms.uProgress;
    shader.uniforms.uFreq = uniforms.uFreq;
    shader.uniforms.uEdge = uniforms.uEdge;
    shader.uniforms.uEdgeColor = uniforms.uEdgeColor;
    shader.uniforms.uEdgeIntensity = uniforms.uEdgeIntensity;

    const vertexPars = getSection('VERTEX_PARS');
    const vertexMain = getSection('VERTEX_MAIN');
    const fragmentPars = getSection('FRAGMENT_PARS');
    const fragmentMain = getSection('FRAGMENT_MAIN');

    if (vertexPars) {
      shader.vertexShader = vertexPars + '\n' + shader.vertexShader;
    }
    if (vertexMain) {
      if (shader.vertexShader.includes('#include <worldpos_vertex>')) {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>\n${vertexMain}`,
        );
      } else {
        shader.vertexShader = shader.vertexShader.replace(
          'void main() {',
          `void main() {\n${vertexMain}`,
        );
      }
    }

    if (fragmentPars) {
      shader.fragmentShader = fragmentPars + '\n' + shader.fragmentShader;
    }
    if (fragmentMain) {
      if (shader.fragmentShader.includes('#include <dithering_fragment>')) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `${fragmentMain}\n#include <dithering_fragment>`,
        );
      } else {
        shader.fragmentShader = shader.fragmentShader.replace(
          'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
          `gl_FragColor = vec4( outgoingLight, diffuseColor.a );\n${fragmentMain}`,
        );
      }
    }
  };

  material.needsUpdate = true;
};
