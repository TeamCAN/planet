import * as THREE from 'three';
import { BiomeId, biomeCatalog } from '@/features/biome';
import terrainBiomeGlsl from '@/features/graphic/shader/glsl/terrainBiome.glsl?raw';

function extractPragma(source: string, name: string): string {
  const pattern = new RegExp(`//\\s*#pragma\\s+${name}\\s*\\n([\\s\\S]*?)(?=//\\s*#pragma|$)`);
  const match = source.match(pattern);
  if (!match) {
    console.warn(`[TerrainBiome] shader section "${name}" not found`);
    return '';
  }
  return match[1].trim();
}

const TERRAIN_BIOME_VERTEX_PARS = extractPragma(terrainBiomeGlsl, 'TERRAIN_BIOME_VERTEX_PARS');
const TERRAIN_BIOME_VERTEX_MAIN = extractPragma(terrainBiomeGlsl, 'TERRAIN_BIOME_VERTEX_MAIN');
const TERRAIN_BIOME_FRAGMENT_PARS = extractPragma(terrainBiomeGlsl, 'TERRAIN_BIOME_FRAGMENT_PARS');
const TERRAIN_BIOME_FRAGMENT_COLOR = extractPragma(terrainBiomeGlsl, 'TERRAIN_BIOME_FRAGMENT_COLOR');

export class TerrainBiomeMaterial extends THREE.MeshStandardMaterial {
  constructor(params: THREE.MeshStandardMaterialParameters = {}) {
    super(params);

    const snowColor = biomeCatalog.get(BiomeId.Snow).color;
    const rockColor = biomeCatalog.get(BiomeId.Rock).color;
    const underwaterColor = biomeCatalog.get(BiomeId.Underwater).color;
    const previousCacheKey = this.customProgramCacheKey.bind(this);

    this.onBeforeCompile = (shader) => {
      shader.uniforms.uBiomeSnowColor = { value: snowColor };
      shader.uniforms.uBiomeRockColor = { value: rockColor };
      shader.uniforms.uBiomeUnderwaterColor = { value: underwaterColor };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\n${TERRAIN_BIOME_VERTEX_PARS}`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\n${TERRAIN_BIOME_VERTEX_MAIN}`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${TERRAIN_BIOME_FRAGMENT_PARS}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>\n${TERRAIN_BIOME_FRAGMENT_COLOR}`,
        );
    };

    this.customProgramCacheKey = () => `${previousCacheKey()}|terrain-biome-v14`;
  }
}
