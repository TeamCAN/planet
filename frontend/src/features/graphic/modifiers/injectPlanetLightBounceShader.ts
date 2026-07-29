import * as THREE from 'three';
import planetBounceShader from '@/features/graphic/shader/glsl/planetLightBounce.glsl?raw';
import { planetBounceUniforms } from '@/features/graphic/planetBounceTexture';

const injectedMaterials = new WeakSet<THREE.Material>();

export const injectPlanetShader = (material: THREE.Material) => {
  if (injectedMaterials.has(material)) return;
  injectedMaterials.add(material);

  const previous = material.onBeforeCompile;
  const previousCacheKey = material.customProgramCacheKey.bind(material);

  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);

    shader.uniforms.uPlanetBounceMap = planetBounceUniforms.uPlanetBounceMap;
    shader.uniforms.uPlanetCenter = planetBounceUniforms.uPlanetCenter;
    shader.uniforms.uSurfaceMinRadius = planetBounceUniforms.uSurfaceMinRadius;
    shader.uniforms.uSurfaceRadiusRange = planetBounceUniforms.uSurfaceRadiusRange;
    shader.uniforms.uBounceFalloff = planetBounceUniforms.uBounceFalloff;
    shader.uniforms.uBounceStrength = planetBounceUniforms.uBounceStrength;
    shader.uniforms.uBounceWrap = planetBounceUniforms.uBounceWrap;
    shader.uniforms.uBounceSaturation = planetBounceUniforms.uBounceSaturation;
    shader.uniforms.uBounceSunDirection = planetBounceUniforms.uBounceSunDirection;
    shader.uniforms.uBounceSunColor = planetBounceUniforms.uBounceSunColor;
    shader.uniforms.uBounceSunIntensity = planetBounceUniforms.uBounceSunIntensity;
    shader.uniforms.uBounceSkyColor = planetBounceUniforms.uBounceSkyColor;
    shader.uniforms.uBounceSkyIntensity = planetBounceUniforms.uBounceSkyIntensity;

    const getSection = (tag: string): string => {
      const startTag = `// ---${tag}---`;
      const startIdx = planetBounceShader.indexOf(startTag);
      if (startIdx === -1) return '';

      const contentStart = startIdx + startTag.length;
      const nextTag = planetBounceShader.indexOf('// ---', contentStart);
      const contentEnd = nextTag === -1 ? planetBounceShader.length : nextTag;
      return planetBounceShader.substring(contentStart, contentEnd).trim();
    };

    const vertexPars = getSection('VERTEX_PARS');
    const vertexMain = getSection('VERTEX_MAIN');
    if (vertexPars) {
      shader.vertexShader = `${vertexPars}\n${shader.vertexShader}`;
    }
    if (vertexMain) {
      const anchor = shader.vertexShader.includes('#include <worldpos_vertex>')
        ? '#include <worldpos_vertex>'
        : '#include <project_vertex>';
      shader.vertexShader = shader.vertexShader.replace(
        anchor,
        `${anchor}\n${vertexMain}`,
      );
    }

    const fragmentPars = getSection('FRAGMENT_PARS');
    const fragmentMain = getSection('FRAGMENT_MAIN');
    if (fragmentPars) {
      shader.fragmentShader = `${fragmentPars}\n${shader.fragmentShader}`;
    }
    if (fragmentMain) {
      if (shader.fragmentShader.includes('#include <opaque_fragment>')) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `${fragmentMain}\n#include <opaque_fragment>`,
        );
      } else {
        shader.fragmentShader = shader.fragmentShader.replace(
          'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
          `${fragmentMain}\ngl_FragColor = vec4( outgoingLight, diffuseColor.a );`,
        );
      }
    }
  };

  material.customProgramCacheKey = () => `${previousCacheKey()}|planet-light-bounce-v5`;
  material.needsUpdate = true;
};
