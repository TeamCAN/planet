import * as THREE from 'three';

export interface SnowableBiome {
    name: string;
    // RGB 매칭 기준 색
    color: THREE.Color;
    // RGB euclidean distance 허용 범위
    tolerance: number;
    // 초기 snow 양 (0~1)
    snowAmount: number;
}

// snow가 쌓일 수 있는 biome 목록
export const SNOWABLE_BIOMES: SnowableBiome[] = [
    { name: 'snow', color: new THREE.Color('#f1f5f8'), tolerance: 0.07, snowAmount: 1.0 },
];

// vertex color → snowAmount (0~1) 분류
export function classifyVertexAsSnowable(r: number, g: number, b: number): number {
    let best = 0;
    for (let i = 0; i < SNOWABLE_BIOMES.length; i++) {
        const biome = SNOWABLE_BIOMES[i];
        const dr = r - biome.color.r;
        const dg = g - biome.color.g;
        const db = b - biome.color.b;
        const dist = Math.sqrt(dr * dr + dg * dg + db * db);
        if (dist <= biome.tolerance && biome.snowAmount > best) {
            best = biome.snowAmount;
        }
    }
    return best;
}
