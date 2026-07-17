import * as THREE from 'three';
import { createNoise3D } from 'simplex-noise';
import alea from 'alea';
import { planetSettings } from '@/features/planet/constants';
import { buildIndexedIcosphereChunk, ICOSAHEDRON_FACE_COUNT } from './indexedIcosahedron';

// Snow shell chunk geometry 빌더

export interface SnowGeometryConfig {
    // chunk당 icosahedron 분할 수
    detail: number;
    // 행성 표면 위 snow 두께
    maxSnowHeight: number;
    // patch noise 주파수 (작을수록 큰 patch)
    patchNoiseScale: number;
    // patch 임계값 (클수록 덜 깔림)
    patchThreshold: number;
    // patch 경계 부드러움 (0 = hard)
    patchEdgeFade: number;
}

const DEFAULTS: SnowGeometryConfig = {
    detail: 256,
    maxSnowHeight: 1.5,
    patchNoiseScale: 0.01,
    patchThreshold: 0.0,
    patchEdgeFade: 0.0,
};

// 단일 base face에 해당하는 snow shell chunk
export interface SnowShellChunk {
    chunkId: number;
    geometry: THREE.BufferGeometry;
}

// chunk cache
let _cachedChunks: SnowShellChunk[] | null = null;
let _cachedConfig: SnowGeometryConfig | null = null;
let _cachedLookup: TerrainLookup | null = null;
let _cachedLookupConfig: SnowGeometryConfig | null = null;

// 캐시된 20개 chunk 반환 (config 변경 시 재빌드)
export function getSnowShellChunks(config: Partial<SnowGeometryConfig> = {}): SnowShellChunk[] {
    const cfg: SnowGeometryConfig = { ...DEFAULTS, ...config };
    if (_cachedChunks && _cachedConfig
        && _cachedConfig.detail === cfg.detail
        && _cachedConfig.maxSnowHeight === cfg.maxSnowHeight
        && _cachedConfig.patchNoiseScale === cfg.patchNoiseScale
        && _cachedConfig.patchThreshold === cfg.patchThreshold
        && _cachedConfig.patchEdgeFade === cfg.patchEdgeFade) {
        return _cachedChunks;
    }
    _cachedChunks = _buildAll(cfg);
    _cachedConfig = cfg;
    return _cachedChunks;
}

// 20개 chunk 전체 빌드
function _buildAll(cfg: SnowGeometryConfig): SnowShellChunk[] {
    console.time(`[Snow] total build (detail=${cfg.detail})`);

    // 지형 lookup 1회 베이크
    console.time('[Snow]   bake terrain lookup');
    const lookup = _getTerrainLookup(cfg);
    console.timeEnd('[Snow]   bake terrain lookup');

    // chunk별 빌드 + 지형 적용
    console.time('[Snow]   build + populate chunks');
    const chunks: SnowShellChunk[] = [];
    const baseR = planetSettings.radius;
    for (let chunkId = 0; chunkId < ICOSAHEDRON_FACE_COUNT; chunkId++) {
        const geo = buildIndexedIcosphereChunk(baseR, cfg.detail, chunkId);
        _applyLookupToChunk(geo, cfg, lookup);
        chunks.push({ chunkId, geometry: geo });
    }
    console.timeEnd('[Snow]   build + populate chunks');

    console.timeEnd(`[Snow] total build (detail=${cfg.detail})`);
    return chunks;
}

export function sampleSnowSurfaceRadius(direction: THREE.Vector3, maxSnowHeight = 0.25): number {
    const cfg: SnowGeometryConfig = { ...DEFAULTS, maxSnowHeight };
    const lookup = _getTerrainLookup(cfg);
    const dir = direction.clone().normalize();
    const elevation = _sampleTerrainLookup(lookup, dir.x, dir.y, dir.z).elevation;
    return planetSettings.radius + elevation + maxSnowHeight;
}

function _getTerrainLookup(cfg: SnowGeometryConfig): TerrainLookup {
    if (_cachedLookup && _cachedLookupConfig
        && _cachedLookupConfig.patchNoiseScale === cfg.patchNoiseScale
        && _cachedLookupConfig.patchThreshold === cfg.patchThreshold
        && _cachedLookupConfig.patchEdgeFade === cfg.patchEdgeFade) {
        return _cachedLookup;
    }
    _cachedLookup = _bakeTerrainLookup(cfg);
    _cachedLookupConfig = cfg;
    return _cachedLookup;
}

// 등장방형도법 지형 lookup
const LOOKUP_W = 1024;
const LOOKUP_H = 512;

interface TerrainLookup {
    // texel당 (elevation, patchValue) interleaved
    data: Float32Array;
    w: number;
    h: number;
}

// 7개 mountain peak 방향 (Geometry.ts와 동일)
const MOUNTAIN_CENTERS: ReadonlyArray<[number, number, number]> = (() => {
    const v = new THREE.Vector3();
    const raw: Array<[number, number, number]> = [
        [0, -1, 0], [1, 0.1, 0], [-1, -0.2, 0.1], [0.2, 0.3, 1],
        [-0.3, 0.2, -1], [0.6, -0.6, 0.6], [-0.5, 0.5, -0.7],
    ];
    return raw.map(([x, y, z]) => {
        v.set(x, y, z).normalize();
        return [v.x, v.y, v.z];
    });
})();

// 지형 lookup 베이크
function _bakeTerrainLookup(cfg: SnowGeometryConfig): TerrainLookup {
    const noise3D = createNoise3D(alea('seed'));
    const patchNoise3D = createNoise3D(alea('snow-patch'));
    const baseR = planetSettings.radius;
    const seaIce = planetSettings.seaLevel + 0.5;
    const baseNoiseScale = planetSettings.baseNoiseScale;
    const baseNoiseAmp = planetSettings.baseNoiseAmplitude;
    const mountainHeight = planetSettings.mountainHeight;
    const mountainScale = planetSettings.mountainScaleFactor;

    const data = new Float32Array(LOOKUP_W * LOOKUP_H * 2);

    for (let y = 0; y < LOOKUP_H; y++) {
        const vNorm = (y + 0.5) / LOOKUP_H;
        const lat = (vNorm - 0.5) * Math.PI;
        const cosLat = Math.cos(lat);
        const sinLat = Math.sin(lat);

        for (let x = 0; x < LOOKUP_W; x++) {
            const uNorm = (x + 0.5) / LOOKUP_W;
            const lon = (uNorm - 0.5) * 2 * Math.PI;

            // (lat, lon)에 대응하는 sphereUp
            const ux = cosLat * Math.cos(lon);
            const uy = sinLat;
            const uz = cosLat * Math.sin(lon);

            const wx = ux * baseR;
            const wy = uy * baseR;
            const wz = uz * baseR;

            // base FBM (5 옥타브)
            const baseNoise = _fbmInline(
                wx * baseNoiseScale, wy * baseNoiseScale, wz * baseNoiseScale,
                5, 0.5, 2.0, noise3D,
            ) * baseNoiseAmp;

            // mountain (7 peak inlined)
            let mtn = 0;
            for (let p = 0; p < MOUNTAIN_CENTERS.length; p++) {
                const peak = MOUNTAIN_CENTERS[p];
                const d = ux * peak[0] + uy * peak[1] + uz * peak[2];
                const w = (d - mountainScale) / 0.15;
                if (w > 0) {
                    const w2 = w * w;
                    const w4 = w2 * w2;
                    const w8 = w4 * w4;
                    mtn += w8 * w4 * mountainHeight;
                }
            }
            let elev = baseNoise + mtn;

            // ice patch (smoothstep + lerp)
            const icePatch = noise3D(ux * 2.5, uy * 2.5, uz * 2.5);
            const iceT = (icePatch - 0.4) / 0.2;
            const iceMask = iceT <= 0 ? 0 : iceT >= 1 ? 1 : iceT * iceT * (3 - 2 * iceT);
            elev = elev + (seaIce - elev) * iceMask;

            // patch noise (2 옥타브)
            const patchVal = _fbmInline(
                wx * cfg.patchNoiseScale, wy * cfg.patchNoiseScale, wz * cfg.patchNoiseScale,
                2, 0.5, 2.0, patchNoise3D,
            );

            const idx = (y * LOOKUP_W + x) * 2;
            data[idx] = elev;
            data[idx + 1] = patchVal;
        }
    }

    return { data, w: LOOKUP_W, h: LOOKUP_H };
}

// lookup texture를 chunk vertex에 적용 (displacement + aSnowable)
function _applyLookupToChunk(
    geo: THREE.BufferGeometry,
    cfg: SnowGeometryConfig,
    lookup: TerrainLookup,
): void {
    const baseR = planetSettings.radius;
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const pos = posAttr.array as Float32Array;
    const N = posAttr.count;
    const aSnowable = new Float32Array(N);
    const normals = new Float32Array(N * 3);

    const edgeLo = cfg.patchThreshold - cfg.patchEdgeFade;
    const edgeSpan = Math.max(1e-4, 2 * cfg.patchEdgeFade);
    const maxSnowH = cfg.maxSnowHeight;
    const seaLevel = planetSettings.seaLevel;

    const W = lookup.w, H = lookup.h;
    const data = lookup.data;
    const TWO_PI = Math.PI * 2;
    const INV_PI = 1 / Math.PI;
    const INV_2PI = 1 / TWO_PI;

    for (let i = 0; i < N; i++) {
        const i3 = i * 3;
        const x = pos[i3], y = pos[i3 + 1], z = pos[i3 + 2];
        const invLen = 1 / Math.hypot(x, y, z);
        const ux = x * invLen, uy = y * invLen, uz = z * invLen;

        // sphereUp → 등장방형 UV
        const lon = Math.atan2(uz, ux);
        const lat = Math.asin(uy < -1 ? -1 : uy > 1 ? 1 : uy);
        const u = lon * INV_2PI + 0.5;
        const v = lat * INV_PI + 0.5;

        // lookup texture bilinear sample
        const fx = u * W - 0.5;
        const fy = v * H - 0.5;
        const x0 = Math.floor(fx);
        const y0 = Math.max(0, Math.min(H - 2, Math.floor(fy)));
        const tx = fx - x0;
        const ty = fy - y0;
        // 경도 wrap, 위도 clamp
        const x0w = ((x0 % W) + W) % W;
        const x1w = (x0w + 1) % W;
        const y1 = y0 + 1;
        const i00 = (y0 * W + x0w) * 2;
        const i10 = (y0 * W + x1w) * 2;
        const i01 = (y1 * W + x0w) * 2;
        const i11 = (y1 * W + x1w) * 2;
        const w00 = (1 - tx) * (1 - ty);
        const w10 = tx * (1 - ty);
        const w01 = (1 - tx) * ty;
        const w11 = tx * ty;
        const elev = w00 * data[i00] + w10 * data[i10] + w01 * data[i01] + w11 * data[i11];
        const patchVal = w00 * data[i00 + 1] + w10 * data[i10 + 1] + w01 * data[i01 + 1] + w11 * data[i11 + 1];

        // snow vertex 위치 = 행성 표면 + maxSnowHeight
        const r = baseR + elev + maxSnowH;
        pos[i3] = ux * r;
        pos[i3 + 1] = uy * r;
        pos[i3 + 2] = uz * r;

        // flatShading용 normal (sphereUp으로 대체)
        normals[i3] = ux;
        normals[i3 + 1] = uy;
        normals[i3 + 2] = uz;

        // snowable mask
        if (elev > seaLevel + 1) {
            const t = patchVal <= edgeLo ? 0
                : patchVal >= edgeLo + edgeSpan ? 1
                : (patchVal - edgeLo) / edgeSpan;
            aSnowable[i] = t * t * (3 - 2 * t);
        } else {
            aSnowable[i] = 0;
        }
    }

    posAttr.needsUpdate = true;
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('aSnowable', new THREE.BufferAttribute(aSnowable, 1));
    geo.computeBoundingSphere();
}

// inline FBM (수백만 회 호출 → 함수 호출 오버헤드 제거)
function _sampleTerrainLookup(lookup: TerrainLookup, ux: number, uy: number, uz: number): { elevation: number; patchValue: number } {
    const W = lookup.w, H = lookup.h;
    const data = lookup.data;
    const lon = Math.atan2(uz, ux);
    const lat = Math.asin(uy < -1 ? -1 : uy > 1 ? 1 : uy);
    const u = lon / (Math.PI * 2) + 0.5;
    const v = lat / Math.PI + 0.5;
    const fx = u * W - 0.5;
    const fy = v * H - 0.5;
    const x0 = Math.floor(fx);
    const y0 = Math.max(0, Math.min(H - 2, Math.floor(fy)));
    const tx = fx - x0;
    const ty = fy - y0;
    const x0w = ((x0 % W) + W) % W;
    const x1w = (x0w + 1) % W;
    const y1 = y0 + 1;
    const i00 = (y0 * W + x0w) * 2;
    const i10 = (y0 * W + x1w) * 2;
    const i01 = (y1 * W + x0w) * 2;
    const i11 = (y1 * W + x1w) * 2;
    const w00 = (1 - tx) * (1 - ty);
    const w10 = tx * (1 - ty);
    const w01 = (1 - tx) * ty;
    const w11 = tx * ty;
    return {
        elevation: w00 * data[i00] + w10 * data[i10] + w01 * data[i01] + w11 * data[i11],
        patchValue: w00 * data[i00 + 1] + w10 * data[i10 + 1] + w01 * data[i01 + 1] + w11 * data[i11 + 1],
    };
}

function _fbmInline(
    x: number, y: number, z: number,
    octaves: number, persistence: number, lacunarity: number,
    noise3D: (x: number, y: number, z: number) => number,
): number {
    let total = 0;
    let frequency = 1;
    let amplitude = 1;
    let maxValue = 0;
    for (let i = 0; i < octaves; i++) {
        total += noise3D(x * frequency, y * frequency, z * frequency) * amplitude;
        maxValue += amplitude;
        amplitude *= persistence;
        frequency *= lacunarity;
    }
    return total / maxValue;
}
