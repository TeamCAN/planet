import * as THREE from 'three';
import planetBounceShader from '@/features/graphic/shader/glsl/planetLightBounce.glsl?raw';
import { planetSettings } from '@/global/constants';
import { snowGlobePalette } from '@/features/graphic/visualPalette';

// Injects the planet light-bounce uniforms and GLSL sections into a material's
// shader via onBeforeCompile, so nearby surfaces appear lit by bounced planet light.
export const injectPlanetShader = (material: THREE.Material) => {
  material.onBeforeCompile = (shader) => {
    // 행성의 반지름
    shader.uniforms.uPlanetRadius = { value: planetSettings.radius }
    // 행성 표면의 색상
    shader.uniforms.uBounceColor = { value: new THREE.Color(snowGlobePalette.snow) };
    // 반사광이 미치는 거리
    shader.uniforms.uFalloff = { value: 50.0 };
    // 반사광의 강도
    shader.uniforms.uStrength = { value: 0.4 };

    // 섹션 추출 함수
    const getSection = (tag: string): string => {
      const startTag = `// ---${tag}---`;
      const startIdx = planetBounceShader.indexOf(startTag);
      
      if (startIdx === -1) return '';
      
      const contentStart = startIdx + startTag.length;
      const nextTag = planetBounceShader.indexOf('// ---', contentStart);
      const contentEnd = nextTag === -1 ? planetBounceShader.length : nextTag;
      
      return planetBounceShader.substring(contentStart, contentEnd).trim();
    };

    // Vertex Shader
    const vertexPars = getSection('VERTEX_PARS');
    const vertexMain = getSection('VERTEX_MAIN');
    
    if (vertexPars) {
      shader.vertexShader = vertexPars + '\n' + shader.vertexShader;
    }
    if (vertexMain) {
      if (shader.vertexShader.includes('#include <color_vertex>')) {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <color_vertex>',
          `#include <color_vertex>\n${vertexMain}`
        );
      } else {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>\n${vertexMain}`
        );
      }
    }

    // Fragment Shader
    const fragmentPars = getSection('FRAGMENT_PARS');
    const fragmentMain = getSection('FRAGMENT_MAIN');
    
    if (fragmentPars) {
      shader.fragmentShader = fragmentPars + '\n' + shader.fragmentShader;
    }
    if (fragmentMain) {
      if (shader.fragmentShader.includes('#include <dithering_fragment>')) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `#include <dithering_fragment>\n${fragmentMain}`
        );
      } else if (shader.fragmentShader.includes('gl_FragColor = vec4( outgoingLight, diffuseColor.a );')) {
        shader.fragmentShader = shader.fragmentShader.replace(
          'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
          `gl_FragColor = vec4( outgoingLight, diffuseColor.a );\n${fragmentMain}`
        );
      } else {
        shader.fragmentShader += '\n' + fragmentMain;
      }
    }
  };
  material.needsUpdate = true;
};
