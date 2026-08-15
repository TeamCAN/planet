import * as THREE from 'three';
import { createNoise3D } from 'simplex-noise';
import alea from 'alea';
import { planetSettings } from '@/features/planet/constants';
import {
    buildIndexedIcosphereChunk,
    buildIndexedIcosphereSubchunk,
    getChunkCorners,
    ICOSAHEDRON_FACE_COUNT,
} from './IndexedIcosahedron';
import { snowShellSettings } from '../config/constants';
import {
    BIOME_WEIGHT_COUNT,
    BiomeId,
    getDominantBiomeId,
    sampleIcePatch,
    writeBiomeWeights,
} from '@/features/biome';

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
    ...snowShellSettings,
};
const SNOW_SHELL_CACHE_VERSION = 7;

// 단일 base face에 해당하는 snow shell chunk
export interface SnowShellChunk {
    chunkId: number;
    geometry: THREE.BufferGeometry;
}

export interface SnowShellSubchunkPayload {
    position: Float32Array;
    normal: Float32Array;
    aSnowable: Float32Array;
    index: Uint16Array | Uint32Array;
    boundingSphere: {
        center: [number, number, number];
        radius: number;
        baseRadius: number;
    };
}

// 여러 LOD detail을 동시에 유지하기 위한 chunk cache
const _chunkCache = new Map<string, SnowShellChunk[]>();
interface SnowSubchunkCacheEntry {
    geometry: THREE.BufferGeometry;
    byteSize: number;
    lastUsed: number;
    detail: number;
}

const _subchunkCache = new Map<string, SnowSubchunkCacheEntry>();
const _lookupCache = new Map<string, TerrainLookup>();
let _subchunkCacheClock = 0;
const _surfaceSampleNoise3D = createNoise3D(alea('seed'));

// 캐시된 20개 chunk 반환 (config 변경 시 재빌드)
export function getSnowShellChunks(config: Partial<SnowGeometryConfig> = {}): SnowShellChunk[] {
    const cfg: SnowGeometryConfig = { ...DEFAULTS, ...config };
    const key = [
        SNOW_SHELL_CACHE_VERSION,
        cfg.detail,
        cfg.patchNoiseScale,
        cfg.patchThreshold,
        cfg.patchEdgeFade,
    ].join('|');

    const cached = _chunkCache.get(key);
    if (cached) {
        cached.forEach(({ geometry }) => ensureSnowBoundingSphere(geometry, cfg.maxSnowHeight));
        return cached;
    }

    const chunks = _buildAll(cfg);
    _chunkCache.set(key, chunks);
    return chunks;
}

export function sampleSnowSurfaceRadius(
    direction: THREE.Vector3,
    maxSnowHeight: number = snowShellSettings.maxSnowHeight,
): number {
    const unitDirection = direction.clone().normalize();
    return planetSettings.radius
        + getTerrainElevation(unitDirection, planetSettings.radius, _surfaceSampleNoise3D)
        + maxSnowHeight;
}

export function getSnowShellSubchunk(
    config: Partial<SnowGeometryConfig>,
    chunkId: number,
    subdivisions: number,
    subJ: number,
    subK: number,
): THREE.BufferGeometry {
    const cfg: SnowGeometryConfig = { ...DEFAULTS, ...config };
    const key = _getSubchunkCacheKey(cfg, chunkId, subdivisions, subJ, subK);

    const cached = _subchunkCache.get(key);
    if (cached) {
        cached.lastUsed = ++_subchunkCacheClock;
        ensureSnowBoundingSphere(cached.geometry, cfg.maxSnowHeight);
        return cached.geometry;
    }

    const geo = buildIndexedIcosphereSubchunk(
        planetSettings.radius,
        cfg.detail,
        chunkId,
        subdivisions,
        subJ,
        subK,
    );
    _applyLookupToChunk(geo, cfg, _getTerrainLookup(cfg), chunkId);
    _subchunkCache.set(key, createSubchunkCacheEntry(geo, cfg.detail));
    return geo;
}

export function buildSnowShellSubchunkPayload(
    config: Partial<SnowGeometryConfig>,
    chunkId: number,
    subdivisions: number,
    subJ: number,
    subK: number,
): SnowShellSubchunkPayload {
    const cfg: SnowGeometryConfig = { ...DEFAULTS, ...config };
    const geo = buildIndexedIcosphereSubchunk(
        planetSettings.radius,
        cfg.detail,
        chunkId,
        subdivisions,
        subJ,
        subK,
    );
    _applyLookupToChunk(geo, cfg, _getTerrainLookup(cfg), chunkId);

    const position = (geo.attributes.position as THREE.BufferAttribute).array as Float32Array;
    const normal = (geo.attributes.normal as THREE.BufferAttribute).array as Float32Array;
    const aSnowable = (geo.attributes.aSnowable as THREE.BufferAttribute).array as Float32Array;
    const index = geo.index?.array as Uint16Array | Uint32Array | undefined;
    const sphere = geo.boundingSphere ?? new THREE.Sphere();
    if (!index) throw new Error('SnowGeometry: indexed subchunk payload expected');

    return {
        position,
        normal,
        aSnowable,
        index,
        boundingSphere: {
            center: [sphere.center.x, sphere.center.y, sphere.center.z],
            radius: sphere.radius,
            baseRadius: geo.userData.snowBaseBoundingRadius ?? sphere.radius,
        },
    };
}

export function putSnowShellSubchunkPayload(
    key: string,
    payload: SnowShellSubchunkPayload,
): THREE.BufferGeometry {
    const cached = _subchunkCache.get(key);
    if (cached) {
        cached.lastUsed = ++_subchunkCacheClock;
        return cached.geometry;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(payload.position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(payload.normal, 3));
    geo.setAttribute('aSnowable', new THREE.BufferAttribute(payload.aSnowable, 1));
    geo.setIndex(new THREE.BufferAttribute(payload.index, 1));
    geo.boundingSphere = new THREE.Sphere(
        new THREE.Vector3(...payload.boundingSphere.center),
        payload.boundingSphere.radius,
    );
    geo.userData.snowBaseBoundingRadius = payload.boundingSphere.baseRadius;
    const detail = Number(key.split('|')[1]) || 0;
    _subchunkCache.set(key, createSubchunkCacheEntry(geo, detail));
    return geo;
}

export function isSnowShellSubchunkCached(
    config: Partial<SnowGeometryConfig>,
    chunkId: number,
    subdivisions: number,
    subJ: number,
    subK: number,
): boolean {
    const cfg: SnowGeometryConfig = { ...DEFAULTS, ...config };
    return _subchunkCache.has(_getSubchunkCacheKey(cfg, chunkId, subdivisions, subJ, subK));
}

export function trimSnowShellSubchunkCache(
    maxBytes: number,
    minDetail: number,
    protectedKeys: ReadonlySet<string>,
): number {
    const candidates = [..._subchunkCache.entries()]
        .filter(([key, entry]) => entry.detail >= minDetail && !protectedKeys.has(key))
        .sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    let totalBytes = 0;

    for (const entry of _subchunkCache.values()) {
        if (entry.detail >= minDetail) totalBytes += entry.byteSize;
    }

    let removed = 0;
    for (const [key, entry] of candidates) {
        if (totalBytes <= maxBytes) break;
        entry.geometry.dispose();
        _subchunkCache.delete(key);
        totalBytes -= entry.byteSize;
        removed++;
    }
    return removed;
}

export function getSnowShellSubchunkCacheKey(
    config: Partial<SnowGeometryConfig>,
    chunkId: number,
    subdivisions: number,
    subJ: number,
    subK: number,
): string {
    const cfg: SnowGeometryConfig = { ...DEFAULTS, ...config };
    return _getSubchunkCacheKey(cfg, chunkId, subdivisions, subJ, subK);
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
        _applyLookupToChunk(geo, cfg, lookup, chunkId);
        chunks.push({ chunkId, geometry: geo });
    }
    console.timeEnd('[Snow]   build + populate chunks');

    console.timeEnd(`[Snow] total build (detail=${cfg.detail})`);
    return chunks;
}

function _getTerrainLookup(cfg: SnowGeometryConfig): TerrainLookup {
    const key = [cfg.patchNoiseScale].join('|');
    const cached = _lookupCache.get(key);
    if (cached) return cached;

    const lookup = _bakeTerrainLookup(cfg);
    _lookupCache.set(key, lookup);
    return lookup;
}

function _getSubchunkCacheKey(
    cfg: SnowGeometryConfig,
    chunkId: number,
    subdivisions: number,
    subJ: number,
    subK: number,
): string {
    return [
        SNOW_SHELL_CACHE_VERSION,
        cfg.detail,
        cfg.patchNoiseScale,
        cfg.patchThreshold,
        cfg.patchEdgeFade,
        chunkId,
        subdivisions,
        subJ,
        subK,
    ].join('|');
}

function createSubchunkCacheEntry(
    geometry: THREE.BufferGeometry,
    detail: number,
): SnowSubchunkCacheEntry {
    let byteSize = geometry.index?.array.byteLength ?? 0;
    for (const attribute of Object.values(geometry.attributes)) {
        byteSize += attribute.array.byteLength;
    }
    return {
        geometry,
        byteSize,
        lastUsed: ++_subchunkCacheClock,
        detail,
    };
}

function ensureSnowBoundingSphere(
    geometry: THREE.BufferGeometry,
    maxSnowHeight: number,
): void {
    const sphere = geometry.boundingSphere;
    if (!sphere) return;

    const baseRadius = typeof geometry.userData.snowBaseBoundingRadius === 'number'
        ? geometry.userData.snowBaseBoundingRadius
        : sphere.radius;
    geometry.userData.snowBaseBoundingRadius = baseRadius;
    sphere.radius = Math.max(sphere.radius, baseRadius + Math.max(0, maxSnowHeight));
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
            const icePatch = sampleIcePatch(ux, uy, uz, noise3D);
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
    chunkId: number,
): void {
    const baseR = planetSettings.radius;
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const pos = posAttr.array as Float32Array;
    const N = posAttr.count;
    const aSnowable = new Float32Array(N);

    const edgeLo = cfg.patchThreshold - cfg.patchEdgeFade;
    const edgeSpan = Math.max(1e-4, 2 * cfg.patchEdgeFade);
    const seaLevel = planetSettings.seaLevel;

    const unit = new THREE.Vector3();
    const terrainSample = new THREE.Vector2();
    const vertexBary = new THREE.Vector3();
    const terrainPoint = new THREE.Vector3();
    const biomeWeights = new Float32Array(BIOME_WEIGHT_COUNT);
    const corners = getChunkCorners(chunkId).map(
        ([x, y, z]) => new THREE.Vector3(x, y, z),
    ) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const chunkFrame = createChunkBaryFrame(corners);
    const terrainFaces = new Map<string, TerrainFace>();
    const terrainNoise3D = createNoise3D(alea('seed'));

    for (let vertexIndex = 0; vertexIndex < N; vertexIndex++) {
        const i3 = vertexIndex * 3;
        const invLen = 1 / Math.hypot(pos[i3], pos[i3 + 1], pos[i3 + 2]);
        unit.set(pos[i3] * invLen, pos[i3 + 1] * invLen, pos[i3 + 2] * invLen);

        sampleTerrainLookup(lookup, unit.x, unit.y, unit.z, terrainSample);
        const elev = terrainSample.x;
        const patchVal = terrainSample.y;
        let snowCoverage = 0;
        if (elev > seaLevel + 1) {
            const t = patchVal <= edgeLo ? 0
                : patchVal >= edgeLo + edgeSpan ? 1
                : (patchVal - edgeLo) / edgeSpan;
            snowCoverage = t * t * (3 - 2 * t);
        }
        getChunkBarycentric(chunkFrame, unit, vertexBary);
        const terrainFace = getTerrainFace(
            corners,
            vertexBary,
            planetSettings.detail,
            baseR,
            terrainNoise3D,
            terrainFaces,
        );
        const slope = 1 - Math.max(0, terrainFace.normal.dot(unit));
        const icePatch = sampleIcePatch(unit.x, unit.y, unit.z, terrainNoise3D);
        writeBiomeWeights({ elevation: elev, slope, patch: icePatch }, biomeWeights, 0);
        const dominantBiome = getDominantBiomeId(
            biomeWeights[BiomeId.Snow],
            biomeWeights[BiomeId.Rock],
            biomeWeights[BiomeId.Ice],
            biomeWeights[BiomeId.Underwater],
        );
        aSnowable[vertexIndex] = dominantBiome === BiomeId.Snow ? snowCoverage : 0;

        interpolateTerrainFacePoint(terrainFace, vertexBary, planetSettings.detail, terrainPoint);
        pos[i3] = terrainPoint.x;
        pos[i3 + 1] = terrainPoint.y;
        pos[i3 + 2] = terrainPoint.z;
    }

    posAttr.needsUpdate = true;
    geo.setAttribute('aSnowable', new THREE.BufferAttribute(aSnowable, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    ensureSnowBoundingSphere(geo, cfg.maxSnowHeight);
}

function sampleTerrainLookup(
    lookup: TerrainLookup,
    ux: number,
    uy: number,
    uz: number,
    out: THREE.Vector2,
): THREE.Vector2 {
    const lon = Math.atan2(uz, ux);
    const lat = Math.asin(THREE.MathUtils.clamp(uy, -1, 1));
    const u = lon / (Math.PI * 2) + 0.5;
    const v = lat / Math.PI + 0.5;
    const W = lookup.w;
    const H = lookup.h;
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
    const data = lookup.data;
    out.x = w00 * data[i00] + w10 * data[i10] + w01 * data[i01] + w11 * data[i11];
    out.y = w00 * data[i00 + 1] + w10 * data[i10 + 1] + w01 * data[i01 + 1] + w11 * data[i11 + 1];
    return out;
}

interface ChunkBaryFrame {
    rowA: THREE.Vector3;
    rowB: THREE.Vector3;
    rowC: THREE.Vector3;
}

interface TerrainFaceCorner {
    a: number;
    b: number;
    c: number;
}

interface TerrainFace {
    corners: [TerrainFaceCorner, TerrainFaceCorner, TerrainFaceCorner];
    points: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    normal: THREE.Vector3;
}

function createChunkBaryFrame(
    corners: [THREE.Vector3, THREE.Vector3, THREE.Vector3],
): ChunkBaryFrame {
    const [a, b, c] = corners;
    const rowA = new THREE.Vector3().crossVectors(b, c);
    const rowB = new THREE.Vector3().crossVectors(c, a);
    const rowC = new THREE.Vector3().crossVectors(a, b);
    const invDet = 1 / a.dot(rowA);
    rowA.multiplyScalar(invDet);
    rowB.multiplyScalar(invDet);
    rowC.multiplyScalar(invDet);
    return { rowA, rowB, rowC };
}

function getChunkBarycentric(
    frame: ChunkBaryFrame,
    unit: THREE.Vector3,
    out: THREE.Vector3,
): THREE.Vector3 {
    const a = frame.rowA.dot(unit);
    const b = frame.rowB.dot(unit);
    const c = frame.rowC.dot(unit);
    const invSum = 1 / Math.max(1e-8, a + b + c);
    return out.set(a * invSum, b * invSum, c * invSum);
}

function getTerrainFace(
    corners: [THREE.Vector3, THREE.Vector3, THREE.Vector3],
    bary: THREE.Vector3,
    detail: number,
    baseR: number,
    terrainNoise3D: (x: number, y: number, z: number) => number,
    cache: Map<string, TerrainFace>,
): TerrainFace {
    const faceCorners = getTerrainFaceCorners(bary.y, bary.z, detail);
    const key = [
        faceCorners[0].a, faceCorners[0].b, faceCorners[0].c,
        faceCorners[1].a, faceCorners[1].b, faceCorners[1].c,
        faceCorners[2].a, faceCorners[2].b, faceCorners[2].c,
    ].join(':');
    const cached = cache.get(key);
    if (cached) return cached;

    const p0 = getTerrainFacePoint(corners, faceCorners[0], detail, baseR, terrainNoise3D);
    const p1 = getTerrainFacePoint(corners, faceCorners[1], detail, baseR, terrainNoise3D);
    const p2 = getTerrainFacePoint(corners, faceCorners[2], detail, baseR, terrainNoise3D);
    const normal = new THREE.Vector3()
        .subVectors(p1, p0)
        .cross(new THREE.Vector3().subVectors(p2, p0))
        .normalize();
    const outward = new THREE.Vector3().addVectors(p0, p1).add(p2).normalize();
    if (normal.dot(outward) < 0) normal.multiplyScalar(-1);
    const terrainFace: TerrainFace = {
        corners: faceCorners,
        points: [p0, p1, p2],
        normal,
    };
    cache.set(key, terrainFace);
    return terrainFace;
}

function interpolateTerrainFacePoint(
    face: TerrainFace,
    bary: THREE.Vector3,
    detail: number,
    out: THREE.Vector3,
): THREE.Vector3 {
    const scaledB = THREE.MathUtils.clamp(bary.y, 0, 1) * detail;
    const scaledC = THREE.MathUtils.clamp(bary.z, 0, 1) * detail;
    const [c0, c1, c2] = face.corners;
    const b10 = c1.b - c0.b;
    const c10 = c1.c - c0.c;
    const b20 = c2.b - c0.b;
    const c20 = c2.c - c0.c;
    const pb = scaledB - c0.b;
    const pc = scaledC - c0.c;
    const det = b10 * c20 - c10 * b20;

    if (Math.abs(det) < 1e-8) {
        return out.copy(face.points[0]);
    }

    const w1 = (pb * c20 - pc * b20) / det;
    const w2 = (b10 * pc - c10 * pb) / det;
    const w0 = 1 - w1 - w2;
    return out
        .set(0, 0, 0)
        .addScaledVector(face.points[0], w0)
        .addScaledVector(face.points[1], w1)
        .addScaledVector(face.points[2], w2);
}

function getTerrainFaceCorners(
    baryB: number,
    baryC: number,
    detail: number,
): [TerrainFaceCorner, TerrainFaceCorner, TerrainFaceCorner] {
    const scaledB = THREE.MathUtils.clamp(baryB, 0, 1) * detail;
    const scaledC = THREE.MathUtils.clamp(baryC, 0, 1) * detail;
    let j = Math.min(detail - 1, Math.max(0, Math.floor(scaledB)));
    let k = Math.min(detail - 1, Math.max(0, Math.floor(scaledC)));

    while (j + k >= detail) {
        const fracB = scaledB - j;
        const fracC = scaledC - k;
        if (j > 0 && (k === 0 || fracB < fracC)) j--;
        else k--;
    }

    const a = detail - j - k;
    if (a >= 2 && (scaledB - j) + (scaledC - k) > 1) {
        return [
            { a: a - 2, b: j + 1, c: k + 1 },
            { a: a - 1, b: j, c: k + 1 },
            { a: a - 1, b: j + 1, c: k },
        ];
    }

    return [
        { a, b: j, c: k },
        { a: a - 1, b: j + 1, c: k },
        { a: a - 1, b: j, c: k + 1 },
    ];
}

function getTerrainFacePoint(
    corners: [THREE.Vector3, THREE.Vector3, THREE.Vector3],
    bary: TerrainFaceCorner,
    detail: number,
    baseR: number,
    terrainNoise3D: (x: number, y: number, z: number) => number,
): THREE.Vector3 {
    const invDetail = 1 / detail;
    const dir = new THREE.Vector3()
        .addScaledVector(corners[0], bary.a * invDetail)
        .addScaledVector(corners[1], bary.b * invDetail)
        .addScaledVector(corners[2], bary.c * invDetail)
        .normalize();
    applyTerrainTangentialJitter(dir, 1.0515 / detail * planetSettings.vertexJitter, terrainNoise3D);
    return dir.multiplyScalar(baseR + getTerrainElevation(dir, baseR, terrainNoise3D));
}

const _terrainJitterBasis = new THREE.Vector3();
const _terrainJitterTangentA = new THREE.Vector3();
const _terrainJitterTangentB = new THREE.Vector3();
const _terrainWarped = new THREE.Vector3();

function applyTerrainTangentialJitter(
    unitV: THREE.Vector3,
    magnitude: number,
    noise3D: (x: number, y: number, z: number) => number,
): void {
    if (magnitude <= 0) return;

    const useY = Math.abs(unitV.y) < 0.99;
    _terrainJitterBasis.set(0, useY ? 1 : 0, useY ? 0 : 1);
    _terrainJitterTangentA.crossVectors(_terrainJitterBasis, unitV).normalize();
    _terrainJitterTangentB.crossVectors(unitV, _terrainJitterTangentA);

    const jA = noise3D(unitV.x * 137.0, unitV.y * 137.0, unitV.z * 137.0);
    const jB = noise3D(unitV.x * 137.0 + 53.1, unitV.y * 137.0 - 17.7, unitV.z * 137.0 + 91.3);

    unitV
        .addScaledVector(_terrainJitterTangentA, jA * magnitude)
        .addScaledVector(_terrainJitterTangentB, jB * magnitude)
        .normalize();
}

function getTerrainElevation(
    unitV: THREE.Vector3,
    baseR: number,
    noise3D: (x: number, y: number, z: number) => number,
): number {
    const vx = unitV.x * baseR;
    const vy = unitV.y * baseR;
    const vz = unitV.z * baseR;

    const wx = _fbmInline(vx, vy, vz, 3, 0.5, 2.0, noise3D) * 0.5;
    const wy = _fbmInline(vy, vz, vx + 10, 3, 0.8, 2.0, noise3D) * 0.5;
    const wz = _fbmInline(vz, vx, vy + 20, 3, 0.1, 2.0, noise3D) * 0.5;
    _terrainWarped.set(vx + wx, vy + wy, vz + wz);

    const baseNoise = _fbmInline(
        _terrainWarped.x * planetSettings.baseNoiseScale,
        _terrainWarped.y * planetSettings.baseNoiseScale,
        _terrainWarped.z * planetSettings.baseNoiseScale,
        5, 0.5, 2.0, noise3D,
    ) * planetSettings.baseNoiseAmplitude;

    let finalElevation = baseNoise + getTerrainMountainHeight(unitV);

    if (finalElevation < planetSettings.seaLevel) {
        finalElevation = getAdjustedTerrainWaterDepth(
            finalElevation,
            planetSettings.seaLevel,
        );
    }

    const icePatch = sampleIcePatch(unitV.x, unitV.y, unitV.z, noise3D);
    const iceMask = THREE.MathUtils.smoothstep(icePatch, 0.4, 0.6);
    return THREE.MathUtils.lerp(finalElevation, planetSettings.seaLevel + 0.5, iceMask);
}

function getTerrainMountainHeight(unitV: THREE.Vector3): number {
    let totalMountainHeight = 0;
    for (let i = 0; i < MOUNTAIN_CENTERS.length; i++) {
        const peak = MOUNTAIN_CENTERS[i];
        const dot = unitV.x * peak[0] + unitV.y * peak[1] + unitV.z * peak[2];
        const weight = Math.max(0, (dot - planetSettings.mountainScaleFactor) / 0.15);
        totalMountainHeight += Math.pow(weight, 12) * planetSettings.mountainHeight;
    }
    return totalMountainHeight;
}

function getAdjustedTerrainWaterDepth(
    baseElevation: number,
    seaLevel: number,
): number {
    const depth = seaLevel - baseElevation;
    // 렌더 지형과 같은 비율로 해저 높이를 압축해 눈 표면 조회 결과를 일치시킨다.
    return seaLevel - depth * planetSettings.underwaterDepthScale;
}

// inline FBM (수백만 회 호출 → 함수 호출 오버헤드 제거)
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
