import * as THREE from 'three';
import { planetSettings } from '@/features/planet/constants';
import {
    ICOSAHEDRON_FACE_COUNT,
    findChunkForSphereUp,
    getSphereBarycentricForFace,
    getChunkCorners,
} from '../geometry/IndexedIcosahedron';

// 청크별 눈 잔량의 로컬 CPU 캐시

// chunk 한 변 텍셀 수
export const SNOW_CHUNK_RES = 1024;
const TEXELS_PER_CHUNK = SNOW_CHUNK_RES * SNOW_CHUNK_RES;
const PLANET_R = planetSettings.radius;

type ChangeListener = (chunkId: number) => void;

class SnowChunkStoreImpl {
    // 20개 chunk의 byte buffer (255 = full snow, 0 = fully carved)
    private readonly _chunks: Uint8Array[] = [];
    private readonly _dirty: boolean[] = [];
    private _listeners: ChangeListener[] = [];

    // scratch
    private _baryScratch = new Float32Array(3);
    private _lastSampleChunkId = -1;
    private mutationRevision = 0;
    get revision(): number { return this.mutationRevision; }

    constructor() {
        for (let i = 0; i < ICOSAHEDRON_FACE_COUNT; i++) {
            const buf = new Uint8Array(TEXELS_PER_CHUNK);
            buf.fill(255);
            this._chunks.push(buf);
            this._dirty.push(false);
        }
    }

    // chunk 변경 알림 구독
    onChange(cb: ChangeListener): () => void {
        this._listeners.push(cb);
        return () => {
            this._listeners = this._listeners.filter((l) => l !== cb);
        };
    }

    // 지정 chunk의 raw snow buffer 반환
    getChunk(chunkId: number): Uint8Array {
        return this._chunks[chunkId];
    }

    // 외부 데이터로 chunk 통째로 교체 (persistence load 용)
    setChunk(chunkId: number, data: Uint8Array): void {
        if (data.length !== TEXELS_PER_CHUNK) {
            throw new Error(
                `[SnowChunkStore] chunk ${chunkId}: expected ${TEXELS_PER_CHUNK} bytes, got ${data.length}`,
            );
        }
        this._chunks[chunkId].set(data);
        this._dirty[chunkId] = true;
        this._notify(chunkId);
    }

    // 전체 chunk를 full snow로 초기화
    resetAll(): void {
        for (let i = 0; i < this._chunks.length; i++) {
            this._chunks[i].fill(255);
            this._dirty[i] = true;
            this._notify(i);
        }
    }

    isDirty(chunkId: number): boolean {
        return this._dirty[chunkId];
    }

    clearDirty(chunkId: number): void {
        this._dirty[chunkId] = false;
    }

    // 월드 좌표에 원형 brush 한 번 stamp (snow는 감소만)
    // hardness: GPU brush와 동일한 sharp 모양 (반경 hardness까지 완전 carve, 외곽만 smoothstep)
    stampPoint(wx: number, wy: number, wz: number, worldRadius: number, hardness: number = 0.92): void {
        if (worldRadius <= 0) return;
        if (hardness < 0) hardness = 0;
        if (hardness > 0.999) hardness = 0.999;

        // brush 방향
        const invLen = 1 / Math.hypot(wx, wy, wz);
        const sx = wx * invLen, sy = wy * invLen, sz = wz * invLen;

        // brush의 각도 반경
        const angRadius = worldRadius / PLANET_R;
        const cosThreshold = Math.cos(angRadius);
        const innerAngle = angRadius * hardness;
        const cosInner = Math.cos(Math.min(Math.PI, innerAngle));
        const baryHalfRange = angRadius * 2;
        for (let chunkId = 0; chunkId < ICOSAHEDRON_FACE_COUNT; chunkId++) {
            if (!getSphereBarycentricForFace(chunkId, sx, sy, sz, this._baryScratch)) continue;
            const bi = this._baryScratch[0];
            const bj = this._baryScratch[1];
            const bk = this._baryScratch[2];
            if (bi < -baryHalfRange || bj < -baryHalfRange || bk < -baryHalfRange) continue;

            const jLo = Math.max(0, bj - baryHalfRange);
            const jHi = Math.min(1, bj + baryHalfRange);
            const kLo = Math.max(0, bk - baryHalfRange);
            const kHi = Math.min(1, bk + baryHalfRange);

            // brush 영향 범위의 텍셀 bounding box
            const R = SNOW_CHUNK_RES;
            const xMin = Math.max(0, Math.floor(jLo * R));
            const xMax = Math.min(R - 1, Math.ceil(jHi * R));
            const yMin = Math.max(0, Math.floor(kLo * R));
            const yMax = Math.min(R - 1, Math.ceil(kHi * R));

            const corners = getChunkCorners(chunkId);
            const c0 = corners[0], c1 = corners[1], c2 = corners[2];
            const c0x = c0[0], c0y = c0[1], c0z = c0[2];
            const c1x = c1[0], c1y = c1[1], c1z = c1[2];
            const c2x = c2[0], c2y = c2[1], c2z = c2[2];
            const invR = 1 / R;

            const buf = this._chunks[chunkId];
            const invAngRadius = 1 / angRadius;
            const invFalloffRange = 1 / (1 - hardness);
            let modified = false;

            // 각 텍셀에 대한 brush carve (GPU brush와 동일한 sharp 모양)
            for (let y = yMin; y <= yMax; y++) {
                const k = (y + 0.5) * invR;
                const baseIdx = y * R;
                for (let x = xMin; x <= xMax; x++) {
                    const idx = baseIdx + x;
                    if (buf[idx] === 0) continue;
                    const j = (x + 0.5) * invR;
                    const i = 1 - j - k;
                    if (i < 0) continue;

                    // 텍셀의 sphereUp 방향
                    const dx = c0x * i + c1x * j + c2x * k;
                    const dy = c0y * i + c1y * j + c2y * k;
                    const dz = c0z * i + c1z * j + c2z * k;
                    const dInv = 1 / Math.hypot(dx, dy, dz);
                    const cosAng = (dx * sx + dy * sy + dz * sz) * dInv;
                    if (cosAng < cosThreshold) continue;

                    // 중심부터 hardness까지 완전 carve, 외곽만 smoothstep
                    let erase = 0;
                    // hardness 경계의 반올림 오차를 피하고 확실한 내부만 acos 생략
                    if (innerAngle < Math.PI && cosAng <= cosInner + 1e-12) {
                        const ang = cosAng >= 1 ? 0 : Math.acos(cosAng);
                        const distNorm = ang * invAngRadius;
                        if (distNorm > hardness) {
                            const u = (distNorm - hardness) * invFalloffRange;
                            erase = u * u * (3 - 2 * u);
                        }
                    }

                    // min-blend
                    const target = (erase * 255) | 0;
                    if (buf[idx] > target) {
                        buf[idx] = target;
                        modified = true;
                    }
                }
            }

            if (modified) {
                this._dirty[chunkId] = true;
                this._notify(chunkId);
            }
        }
    }

    // 두 점 사이를 잇는 line trail stamp
    stampLine(
        ax: number, ay: number, az: number,
        bx: number, by: number, bz: number,
        worldRadius: number,
        subdivRatio: number = 0.4,
        hardness: number = 0.92,
    ): void {
        if (worldRadius <= 0) return;
        const dx = bx - ax, dy = by - ay, dz = bz - az;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 1e-6) {
            this.stampPoint(ax, ay, az, worldRadius, hardness);
            return;
        }
        const stepSize = Math.max(0.001, worldRadius * subdivRatio);
        const steps = Math.max(1, Math.ceil(dist / stepSize));
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            this.stampPoint(ax + dx * t, ay + dy * t, az + dz * t, worldRadius, hardness);
        }
    }

    restorePoint(wx: number, wy: number, wz: number, worldRadius: number): void {
        if (worldRadius <= 0) return;
        const invLen = 1 / Math.hypot(wx, wy, wz);
        const sx = wx * invLen, sy = wy * invLen, sz = wz * invLen;
        const angRadius = worldRadius / PLANET_R;
        const cosThreshold = Math.cos(angRadius);
        const baryHalfRange = angRadius * 2;
        const R = SNOW_CHUNK_RES;
        const invR = 1 / R;
        for (let chunkId = 0; chunkId < ICOSAHEDRON_FACE_COUNT; chunkId++) {
            if (!getSphereBarycentricForFace(chunkId, sx, sy, sz, this._baryScratch)) continue;
            const [bi, bj, bk] = this._baryScratch;
            if (bi < -baryHalfRange || bj < -baryHalfRange || bk < -baryHalfRange) continue;
            const xMin = Math.max(0, Math.floor(Math.max(0, bj - baryHalfRange) * R));
            const xMax = Math.min(R - 1, Math.ceil(Math.min(1, bj + baryHalfRange) * R));
            const yMin = Math.max(0, Math.floor(Math.max(0, bk - baryHalfRange) * R));
            const yMax = Math.min(R - 1, Math.ceil(Math.min(1, bk + baryHalfRange) * R));
            const [c0, c1, c2] = getChunkCorners(chunkId);
            const buf = this._chunks[chunkId];
            let modified = false;

            for (let y = yMin; y <= yMax; y++) {
                const k = (y + 0.5) * invR;
                const baseIdx = y * R;
                for (let x = xMin; x <= xMax; x++) {
                    const idx = baseIdx + x;
                    if (buf[idx] === 255) continue;
                    const j = (x + 0.5) * invR;
                    const i = 1 - j - k;
                    if (i < 0) continue;
                    const dx = c0[0] * i + c1[0] * j + c2[0] * k;
                    const dy = c0[1] * i + c1[1] * j + c2[1] * k;
                    const dz = c0[2] * i + c1[2] * j + c2[2] * k;
                    const dInv = 1 / Math.hypot(dx, dy, dz);
                    if ((dx * sx + dy * sy + dz * sz) * dInv < cosThreshold) continue;
                    if (buf[idx] !== 255) {
                        buf[idx] = 255;
                        modified = true;
                    }
                }
            }
            if (modified) {
                this._dirty[chunkId] = true;
                this._notify(chunkId);
            }
        }
    }

    // 월드 좌표의 snow 잔량 샘플 (0~1, bilinear)
    sample(wx: number, wy: number, wz: number): number {
        if (wx * wx + wy * wy + wz * wz < 1e-16) return 1;
        let chunkId = this._lastSampleChunkId;
        if (chunkId < 0 || !getSphereBarycentricForFace(chunkId, wx, wy, wz, this._baryScratch)
            || this._baryScratch[0] <= 1e-5 || this._baryScratch[1] <= 1e-5
            || this._baryScratch[2] <= 1e-5) {
            chunkId = findChunkForSphereUp(wx, wy, wz, this._baryScratch);
        }
        if (chunkId < 0) return 1;
        this._lastSampleChunkId = chunkId;

        const j = this._baryScratch[1];
        const k = this._baryScratch[2];

        const R = SNOW_CHUNK_RES;
        const fx = j * R - 0.5;
        const fy = k * R - 0.5;
        const x0 = Math.max(0, Math.min(R - 2, Math.floor(fx)));
        const y0 = Math.max(0, Math.min(R - 2, Math.floor(fy)));
        const tx = fx - x0;
        const ty = fy - y0;

        const buf = this._chunks[chunkId];
        const i00 = buf[y0 * R + x0];
        const i10 = buf[y0 * R + (x0 + 1)];
        const i01 = buf[(y0 + 1) * R + x0];
        const i11 = buf[(y0 + 1) * R + (x0 + 1)];
        const v = (1 - tx) * (1 - ty) * i00
                + tx * (1 - ty) * i10
                + (1 - tx) * ty * i01
                + tx * ty * i11;
        return v * (1 / 255);
    }

    // snow가 임계값 이상으로 남아있는지 판정
    hasSnowAt(wx: number, wy: number, wz: number, threshold: number = 0.5): boolean {
        return this.sample(wx, wy, wz) >= threshold;
    }

    // 직렬화용 chunk 배열 read-only 접근
    snapshotChunks(): ReadonlyArray<Uint8Array> {
        return this._chunks;
    }

    private _notify(chunkId: number): void {
        this.mutationRevision++;
        for (let i = 0; i < this._listeners.length; i++) {
            this._listeners[i](chunkId);
        }
    }
}

export const SnowChunkStore = new SnowChunkStoreImpl();

// THREE.Vector3 입력용 helper
export function stampPointVec(v: THREE.Vector3, radius: number): void {
    SnowChunkStore.stampPoint(v.x, v.y, v.z, radius);
}
export function stampLineVec(a: THREE.Vector3, b: THREE.Vector3, radius: number): void {
    SnowChunkStore.stampLine(a.x, a.y, a.z, b.x, b.y, b.z, radius);
}
export function sampleVec(v: THREE.Vector3): number {
    return SnowChunkStore.sample(v.x, v.y, v.z);
}
export function hasSnowAtVec(v: THREE.Vector3, threshold: number = 0.5): boolean {
    return SnowChunkStore.hasSnowAt(v.x, v.y, v.z, threshold);
}
