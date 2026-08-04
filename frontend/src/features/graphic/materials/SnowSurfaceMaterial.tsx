import * as THREE from 'three';
import snowSurfaceGlsl from '@/features/graphic/shader/glsl/snowSurface.glsl?raw';
import { SnowDepthField } from '@/features/planet/snow/snowDepthField';
import { snowShellSettings } from '@/features/planet/snow/constants';
import { snowGlobePalette } from '@/features/graphic/visualPalette';

export const MAX_IMPACT_HILLS = 128;

// GLSL #pragma 섹션 추출
function extractPragma(src: string, name: string): string {
    const re = new RegExp(`//\\s*#pragma\\s+${name}\\s*\\n([\\s\\S]*?)(?=//\\s*#pragma|$)`);
    const m = src.match(re);
    if (!m) {
        console.warn(`[Snow] extractPragma: section "${name}" not found`);
        return '';
    }
    return m[1].trim();
}

const VERTEX_PARS = extractPragma(snowSurfaceGlsl, 'SNOW_VERTEX_PARS');
const VERTEX_MAIN = extractPragma(snowSurfaceGlsl, 'SNOW_VERTEX_MAIN');
const FRAGMENT_PARS = extractPragma(snowSurfaceGlsl, 'SNOW_FRAGMENT_PARS');
const FRAGMENT_MAIN = extractPragma(snowSurfaceGlsl, 'SNOW_FRAGMENT_MAIN');

export interface SnowSurfaceUniforms {
    uSnowDepth: { value: THREE.Texture };
    uSnowCamVP: { value: THREE.Matrix4 };
    uSnowColor: { value: THREE.Color };
    uMaxSnowHeight: { value: number };
    uCarveDepth: { value: number };
    uImpactHillCount: { value: number };
    uImpactHillCenterRadius: { value: THREE.Vector4[] };
    uImpactHillParams: { value: THREE.Vector4[] };
    uImpactHillColor: { value: THREE.Color };
}

export interface SnowSurfaceMaterialParams extends THREE.MeshStandardMaterialParameters {
    snowColor?: THREE.ColorRepresentation;
    // snow shell의 시각적 두께
    maxSnowHeight?: number;
    // 깎인 vertex를 행성 표면 아래로 미는 거리
    carveDepth?: number;
}

// MeshStandardMaterial + snow displacement/color 주입
export class SnowSurfaceMaterial extends THREE.MeshStandardMaterial {
    public readonly snowUniforms: SnowSurfaceUniforms;

    // Sets up snow-related uniforms and hooks onBeforeCompile to inject the
    // snow displacement/color GLSL sections into the standard material shader.
    constructor(params: SnowSurfaceMaterialParams = {}) {
        const { snowColor, maxSnowHeight, carveDepth, ...rest } = params;
        super(rest);

        this.snowUniforms = {
            uSnowDepth: SnowDepthField.snowDepthUniform,
            uSnowCamVP: SnowDepthField.snowCamVPUniform,
            uSnowColor: { value: new THREE.Color(snowColor ?? snowGlobePalette.snow) },
            uMaxSnowHeight: { value: maxSnowHeight ?? snowShellSettings.maxSnowHeight },
            uCarveDepth: { value: carveDepth ?? 1.0 },
            uImpactHillCount: { value: 0 },
            uImpactHillCenterRadius: { value: Array.from({ length: MAX_IMPACT_HILLS }, () => new THREE.Vector4()) },
            uImpactHillParams: { value: Array.from({ length: MAX_IMPACT_HILLS }, () => new THREE.Vector4()) },
            uImpactHillColor: { value: new THREE.Color('#5aa8d8') },
        };

        // 행성과 동일 깊이면 행성이 덮도록 strict less
        this.depthFunc = THREE.LessDepth;

        this.onBeforeCompile = (shader) => {
            shader.uniforms.uSnowDepth = this.snowUniforms.uSnowDepth;
            shader.uniforms.uSnowCamVP = this.snowUniforms.uSnowCamVP;
            shader.uniforms.uSnowColor = this.snowUniforms.uSnowColor;
            shader.uniforms.uMaxSnowHeight = this.snowUniforms.uMaxSnowHeight;
            shader.uniforms.uCarveDepth = this.snowUniforms.uCarveDepth;
            shader.uniforms.uImpactHillCount = this.snowUniforms.uImpactHillCount;
            shader.uniforms.uImpactHillCenterRadius = this.snowUniforms.uImpactHillCenterRadius;
            shader.uniforms.uImpactHillParams = this.snowUniforms.uImpactHillParams;
            shader.uniforms.uImpactHillColor = this.snowUniforms.uImpactHillColor;

            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
                .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_MAIN}`);

            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
                .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAGMENT_MAIN}`);
        };
    }

    // Convenience accessor for the current snow color uniform value.
    get snowColor(): THREE.Color { return this.snowUniforms.uSnowColor.value; }
}
