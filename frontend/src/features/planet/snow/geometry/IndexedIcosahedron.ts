import * as THREE from 'three';

// Indexed icosphere builder.

// 12 base corners (normalized onto the unit sphere)
const BASE_CORNERS: ReadonlyArray<[number, number, number]> = (() => {
    const t = (1 + Math.sqrt(5)) / 2;
    const raw: Array<[number, number, number]> = [
        [-1,  t,  0], [ 1,  t,  0], [-1, -t,  0], [ 1, -t,  0],
        [ 0, -1,  t], [ 0,  1,  t], [ 0, -1, -t], [ 0,  1, -t],
        [ t,  0, -1], [ t,  0,  1], [-t,  0, -1], [-t,  0,  1],
    ];
    const inv = 1 / Math.hypot(1, t, 0);
    return raw.map(([x, y, z]) => [x * inv, y * inv, z * inv]);
})();

// 20 base faces (CCW)
const BASE_FACES: ReadonlyArray<[number, number, number]> = [
    [0, 11,  5], [0,  5,  1], [0,  1,  7], [0,  7, 10], [0, 10, 11],
    [1,  5,  9], [5, 11,  4], [11,10,  2], [10, 7,  6], [7,  1,  8],
    [3,  9,  4], [3,  4,  2], [3,  2,  6], [3,  6,  8], [3,  8,  9],
    [4,  9,  5], [2,  4, 11], [6,  2, 10], [8,  6,  7], [9,  8,  1],
];

// face → edge index/direction mapping
interface EdgeTable {
    faceEdges: Int32Array;
    faceEdgeDir: Int8Array;
    edgeCount: number;
}

// Maps the 30 unique edges to per-face slots
function buildEdgeTable(): EdgeTable {
    const edgeMap = new Map<number, number>();
    const faceEdges = new Int32Array(20 * 3);
    const faceEdgeDir = new Int8Array(20 * 3);
    let edgeCount = 0;
    for (let f = 0; f < 20; f++) {
        const [c0, c1, c2] = BASE_FACES[f];
        const pairs: Array<[number, number]> = [[c0, c1], [c1, c2], [c2, c0]];
        for (let slot = 0; slot < 3; slot++) {
            const [a, b] = pairs[slot];
            const lo = Math.min(a, b);
            const hi = Math.max(a, b);
            const key = lo * 16 + hi;
            let idx = edgeMap.get(key);
            if (idx === undefined) {
                idx = edgeCount++;
                edgeMap.set(key, idx);
            }
            faceEdges[f * 3 + slot] = idx;
            faceEdgeDir[f * 3 + slot] = a === lo ? 1 : -1;
        }
    }
    return { faceEdges, faceEdgeDir, edgeCount };
}

// Table of (A, B) endpoint corner indices for each edge
function buildEdgeEndpoints(faceEdges: Int32Array, faceEdgeDir: Int8Array, edgeCount: number): Int32Array {
    const out = new Int32Array(edgeCount * 2);
    for (let f = 0; f < 20; f++) {
        const [c0, c1, c2] = BASE_FACES[f];
        const pairs: Array<[number, number]> = [[c0, c1], [c1, c2], [c2, c0]];
        for (let slot = 0; slot < 3; slot++) {
            const eIdx = faceEdges[f * 3 + slot];
            const dir = faceEdgeDir[f * 3 + slot];
            const [a, b] = pairs[slot];
            const lo = dir > 0 ? a : b;
            const hi = dir > 0 ? b : a;
            out[eIdx * 2] = lo;
            out[eIdx * 2 + 1] = hi;
        }
    }
    return out;
}

// Builds an indexed BufferGeometry subdividing the whole sphere by detail level
export function buildIndexedIcosphere(radius: number, detail: number): THREE.BufferGeometry {
    const N = detail;
    if (N < 1) throw new Error('IndexedIcosahedron: detail must be ≥ 1');

    const vertsPerEdge = N - 1;
    const vertsPerFaceInt = ((N - 1) * (N - 2)) / 2;
    const totalVerts = 12 + 30 * vertsPerEdge + 20 * vertsPerFaceInt;
    const totalTris = 20 * N * N;

    const positions = new Float32Array(totalVerts * 3);
    const indices = new Uint32Array(totalTris * 3);

    const edgeBase = 12;
    const faceBase = edgeBase + 30 * vertsPerEdge;

    const { faceEdges, faceEdgeDir, edgeCount } = buildEdgeTable();
    if (edgeCount !== 30) throw new Error('IndexedIcosahedron: edge count mismatch');
    const edgeEndpoints = buildEdgeEndpoints(faceEdges, faceEdgeDir, edgeCount);

    // Place the 12 corner vertices
    for (let c = 0; c < 12; c++) {
        const [x, y, z] = BASE_CORNERS[c];
        positions[c * 3] = x * radius;
        positions[c * 3 + 1] = y * radius;
        positions[c * 3 + 2] = z * radius;
    }

    // Place each edge's interior vertices (A→B direction, indices 1 to N-1)
    if (vertsPerEdge > 0) {
        for (let e = 0; e < 30; e++) {
            const a = edgeEndpoints[e * 2];
            const b = edgeEndpoints[e * 2 + 1];
            const [ax, ay, az] = BASE_CORNERS[a];
            const [bx, by, bz] = BASE_CORNERS[b];
            for (let i = 1; i < N; i++) {
                const t = i / N;
                const x = ax * (1 - t) + bx * t;
                const y = ay * (1 - t) + by * t;
                const z = az * (1 - t) + bz * t;
                const inv = radius / Math.hypot(x, y, z);
                const idx = edgeBase + e * vertsPerEdge + (i - 1);
                positions[idx * 3] = x * inv;
                positions[idx * 3 + 1] = y * inv;
                positions[idx * 3 + 2] = z * inv;
            }
        }
    }

    // Place each face's interior vertices (barycentric scan)
    if (vertsPerFaceInt > 0) {
        for (let f = 0; f < 20; f++) {
            const [c0, c1, c2] = BASE_FACES[f];
            const [a0, a1, a2] = BASE_CORNERS[c0];
            const [b0, b1, b2] = BASE_CORNERS[c1];
            const [d0, d1, d2] = BASE_CORNERS[c2];
            let scan = 0;
            for (let i = 1; i < N - 1; i++) {
                for (let j = 1; j < N - i; j++) {
                    const k = N - i - j;
                    const wA = i / N;
                    const wB = j / N;
                    const wC = k / N;
                    const x = a0 * wA + b0 * wB + d0 * wC;
                    const y = a1 * wA + b1 * wB + d1 * wC;
                    const z = a2 * wA + b2 * wB + d2 * wC;
                    const inv = radius / Math.hypot(x, y, z);
                    const idx = faceBase + f * vertsPerFaceInt + scan;
                    positions[idx * 3] = x * inv;
                    positions[idx * 3 + 1] = y * inv;
                    positions[idx * 3 + 2] = z * inv;
                    scan++;
                }
            }
        }
    }

    // Generate triangle indices
    let ti = 0;
    for (let f = 0; f < 20; f++) {
        const c0 = BASE_FACES[f][0];
        const c1 = BASE_FACES[f][1];
        const c2 = BASE_FACES[f][2];
        const eC0C1 = faceEdges[f * 3];      const dC0C1 = faceEdgeDir[f * 3];
        const eC1C2 = faceEdges[f * 3 + 1];  const dC1C2 = faceEdgeDir[f * 3 + 1];
        const eC2C0 = faceEdges[f * 3 + 2];  const dC2C0 = faceEdgeDir[f * 3 + 2];

        // Convert (i, j) barycentric coordinates into a global vertex index
        const vIdx = (i: number, j: number): number => {
            const k = N - i - j;
            if (i === N) return c0;
            if (j === N) return c1;
            if (k === N) return c2;

            if (k === 0) {
                const posFromC0 = j;
                const storedPos = dC0C1 > 0 ? posFromC0 : N - posFromC0;
                return edgeBase + eC0C1 * vertsPerEdge + (storedPos - 1);
            }
            if (i === 0) {
                const posFromC1 = k;
                const storedPos = dC1C2 > 0 ? posFromC1 : N - posFromC1;
                return edgeBase + eC1C2 * vertsPerEdge + (storedPos - 1);
            }
            if (j === 0) {
                const posFromC2 = i;
                const storedPos = dC2C0 > 0 ? posFromC2 : N - posFromC2;
                return edgeBase + eC2C0 * vertsPerEdge + (storedPos - 1);
            }

            const scan = ((i - 1) * (2 * N - 2 - i)) / 2 + (j - 1);
            return faceBase + f * vertsPerFaceInt + scan;
        };

        for (let i = 0; i < N; i++) {
            for (let j = 0; j < N - i; j++) {
                const v0 = vIdx(i, j);
                const v1 = vIdx(i + 1, j);
                const v2 = vIdx(i, j + 1);
                indices[ti++] = v0;
                indices[ti++] = v1;
                indices[ti++] = v2;
                if (i + j < N - 1) {
                    const v3 = vIdx(i + 1, j + 1);
                    indices[ti++] = v3;
                    indices[ti++] = v2;
                    indices[ti++] = v1;
                }
            }
        }
    }

    if (ti !== totalTris * 3) {
        throw new Error(`IndexedIcosahedron: triangle index count mismatch (${ti} vs ${totalTris * 3})`);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeBoundingSphere();
    return geo;
}

// Number of base faces (= number of chunks)
export const ICOSAHEDRON_FACE_COUNT = 20;

// Returns the chunk's 3 corner unit vectors
export function getChunkCorners(chunkId: number): [
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number],
] {
    const [c0, c1, c2] = BASE_FACES[chunkId];
    return [BASE_CORNERS[c0], BASE_CORNERS[c1], BASE_CORNERS[c2]];
}

export interface IcosphereSubchunkCoord {
    subJ: number;
    subK: number;
}

export function getIcosphereSubchunkCoords(subdivisions: number): IcosphereSubchunkCoord[] {
    const out: IcosphereSubchunkCoord[] = [];
    for (let subK = 0; subK < subdivisions; subK++) {
        for (let subJ = 0; subJ < subdivisions - subK; subJ++) {
            out.push({ subJ, subK });
        }
    }
    return out;
}

// Precompute each face's M⁻¹ matrix (for sphereUp → barycentric conversion)
const _faceInverseM: Float64Array = (() => {
    const out = new Float64Array(20 * 9);
    for (let f = 0; f < 20; f++) {
        const [ci0, ci1, ci2] = BASE_FACES[f];
        const a = BASE_CORNERS[ci0];
        const b = BASE_CORNERS[ci1];
        const c = BASE_CORNERS[ci2];

        // cross product (the 3 rows of M⁻¹, before dividing by det)
        const bcx = b[1] * c[2] - b[2] * c[1];
        const bcy = b[2] * c[0] - b[0] * c[2];
        const bcz = b[0] * c[1] - b[1] * c[0];
        const cax = c[1] * a[2] - c[2] * a[1];
        const cay = c[2] * a[0] - c[0] * a[2];
        const caz = c[0] * a[1] - c[1] * a[0];
        const abx = a[1] * b[2] - a[2] * b[1];
        const aby = a[2] * b[0] - a[0] * b[2];
        const abz = a[0] * b[1] - a[1] * b[0];

        // det(M) = a · (b × c)
        const det = a[0] * bcx + a[1] * bcy + a[2] * bcz;
        const invDet = 1 / det;

        const o = f * 9;
        out[o    ] = bcx * invDet; out[o + 1] = bcy * invDet; out[o + 2] = bcz * invDet;
        out[o + 3] = cax * invDet; out[o + 4] = cay * invDet; out[o + 5] = caz * invDet;
        out[o + 6] = abx * invDet; out[o + 7] = aby * invDet; out[o + 8] = abz * invDet;
    }
    return out;
})();

// Returns the chunkId that the sphereUp direction belongs to, and its barycentric (i, j, k) within that chunk
export function findChunkForSphereUp(
    sx: number, sy: number, sz: number,
    outBary: Float32Array | number[],
): number {
    const EPS = -1e-5;
    for (let f = 0; f < 20; f++) {
        const o = f * 9;
        // α β γ = M⁻¹ · sphereUp
        const a = _faceInverseM[o    ] * sx + _faceInverseM[o + 1] * sy + _faceInverseM[o + 2] * sz;
        const b = _faceInverseM[o + 3] * sx + _faceInverseM[o + 4] * sy + _faceInverseM[o + 5] * sz;
        const c = _faceInverseM[o + 6] * sx + _faceInverseM[o + 7] * sy + _faceInverseM[o + 8] * sz;
        if (a >= EPS && b >= EPS && c >= EPS) {
            const s = a + b + c;
            outBary[0] = a / s;
            outBary[1] = b / s;
            outBary[2] = c / s;
            return f;
        }
    }
    return -1;
}

export function getSphereBarycentricForFace(
    faceId: number, sx: number, sy: number, sz: number,
    outBary: Float32Array | number[],
): boolean {
    const offset = faceId * 9;
    const a = _faceInverseM[offset] * sx + _faceInverseM[offset + 1] * sy + _faceInverseM[offset + 2] * sz;
    const b = _faceInverseM[offset + 3] * sx + _faceInverseM[offset + 4] * sy + _faceInverseM[offset + 5] * sz;
    const c = _faceInverseM[offset + 6] * sx + _faceInverseM[offset + 7] * sy + _faceInverseM[offset + 8] * sz;
    const sum = a + b + c;
    if (sum <= 0) return false;
    outBary[0] = a / sum;
    outBary[1] = b / sum;
    outBary[2] = c / sum;
    return true;
}

// Builds an indexed BufferGeometry for a single base face
export function buildIndexedIcosphereChunk(
    radius: number,
    detail: number,
    chunkId: number,
): THREE.BufferGeometry {
    const N = detail;
    if (N < 1) throw new Error('IndexedIcosahedron: detail must be ≥ 1');
    if (chunkId < 0 || chunkId >= 20) {
        throw new Error(`IndexedIcosahedron: chunkId out of range [0, 19]: ${chunkId}`);
    }

    const face = BASE_FACES[chunkId];
    const cornerVecs: ReadonlyArray<readonly [number, number, number]> = [
        BASE_CORNERS[face[0]], BASE_CORNERS[face[1]], BASE_CORNERS[face[2]],
    ];

    const vCorner = 3;
    const vEdge = (N - 1) * 3;
    const vFaceInt = ((N - 1) * (N - 2)) / 2;
    const totalV = vCorner + vEdge + vFaceInt;
    const totalTri = N * N;

    const positions = new Float32Array(totalV * 3);
    const indices = new Uint32Array(totalTri * 3);

    const edgeBase = 3;
    const faceBase = 3 + 3 * (N - 1);

    // 3 corner vertices
    for (let c = 0; c < 3; c++) {
        const [x, y, z] = cornerVecs[c];
        positions[c * 3] = x * radius;
        positions[c * 3 + 1] = y * radius;
        positions[c * 3 + 2] = z * radius;
    }

    // 3 edges' interior vertices
    if (N > 1) {
        const edgePairs: ReadonlyArray<readonly [number, number]> = [[0, 1], [1, 2], [2, 0]];
        for (let slot = 0; slot < 3; slot++) {
            const [aIdx, bIdx] = edgePairs[slot];
            const [ax, ay, az] = cornerVecs[aIdx];
            const [bx, by, bz] = cornerVecs[bIdx];
            for (let i = 1; i < N; i++) {
                const t = i / N;
                const x = ax * (1 - t) + bx * t;
                const y = ay * (1 - t) + by * t;
                const z = az * (1 - t) + bz * t;
                const inv = radius / Math.hypot(x, y, z);
                const idx = edgeBase + slot * (N - 1) + (i - 1);
                positions[idx * 3] = x * inv;
                positions[idx * 3 + 1] = y * inv;
                positions[idx * 3 + 2] = z * inv;
            }
        }
    }

    // face interior vertices
    if (vFaceInt > 0) {
        let scan = 0;
        const [ax, ay, az] = cornerVecs[0];
        const [bx, by, bz] = cornerVecs[1];
        const [dx, dy, dz] = cornerVecs[2];
        for (let i = 1; i < N - 1; i++) {
            for (let j = 1; j < N - i; j++) {
                const k = N - i - j;
                const wA = i / N, wB = j / N, wC = k / N;
                const x = ax * wA + bx * wB + dx * wC;
                const y = ay * wA + by * wB + dy * wC;
                const z = az * wA + bz * wB + dz * wC;
                const inv = radius / Math.hypot(x, y, z);
                const idx = faceBase + scan;
                positions[idx * 3] = x * inv;
                positions[idx * 3 + 1] = y * inv;
                positions[idx * 3 + 2] = z * inv;
                scan++;
            }
        }
    }

    // (i, j) → chunk-local vertex index
    const vIdx = (i: number, j: number): number => {
        const k = N - i - j;
        if (i === N) return 0;
        if (j === N) return 1;
        if (k === N) return 2;
        if (k === 0) return edgeBase + 0 * (N - 1) + (j - 1);
        if (i === 0) return edgeBase + 1 * (N - 1) + (k - 1);
        if (j === 0) return edgeBase + 2 * (N - 1) + (i - 1);
        return faceBase + ((i - 1) * (2 * N - 2 - i)) / 2 + (j - 1);
    };

    // Generate triangle indices
    let ti = 0;
    for (let i = 0; i < N; i++) {
        for (let j = 0; j < N - i; j++) {
            indices[ti++] = vIdx(i, j);
            indices[ti++] = vIdx(i + 1, j);
            indices[ti++] = vIdx(i, j + 1);
            if (i + j < N - 1) {
                indices[ti++] = vIdx(i + 1, j + 1);
                indices[ti++] = vIdx(i, j + 1);
                indices[ti++] = vIdx(i + 1, j);
            }
        }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeBoundingSphere();
    return geo;
}

export function buildIndexedIcosphereSubchunk(
    radius: number,
    detail: number,
    chunkId: number,
    subdivisions: number,
    subJ: number,
    subK: number,
): THREE.BufferGeometry {
    const N = detail;
    if (N < 1) throw new Error('IndexedIcosahedron: detail must be ≥ 1');
    if (subdivisions < 1) throw new Error('IndexedIcosahedron: subdivisions must be ≥ 1');
    if (chunkId < 0 || chunkId >= 20) {
        throw new Error(`IndexedIcosahedron: chunkId out of range [0, 19]: ${chunkId}`);
    }
    if (subJ < 0 || subK < 0 || subJ + subK >= subdivisions) {
        throw new Error(`IndexedIcosahedron: invalid subchunk (${subJ}, ${subK})/${subdivisions}`);
    }

    const face = BASE_FACES[chunkId];
    const cornerVecs: ReadonlyArray<readonly [number, number, number]> = [
        BASE_CORNERS[face[0]], BASE_CORNERS[face[1]], BASE_CORNERS[face[2]],
    ];

    const positions: number[] = [];
    const indices: number[] = [];
    const vertexIndices = new Map<string, number>();

    const getVertexIndex = (i: number, j: number): number => {
        const key = `${i}:${j}`;
        const cached = vertexIndices.get(key);
        if (cached !== undefined) return cached;

        const k = N - i - j;
        const wA = i / N;
        const wB = j / N;
        const wC = k / N;
        const [ax, ay, az] = cornerVecs[0];
        const [bx, by, bz] = cornerVecs[1];
        const [cx, cy, cz] = cornerVecs[2];
        const x = ax * wA + bx * wB + cx * wC;
        const y = ay * wA + by * wB + cy * wC;
        const z = az * wA + bz * wB + cz * wC;
        const inv = radius / Math.hypot(x, y, z);
        const index = positions.length / 3;
        positions.push(x * inv, y * inv, z * inv);
        vertexIndices.set(key, index);
        return index;
    };

    const shouldInclude = (vertices: ReadonlyArray<readonly [number, number]>) => {
        let jSum = 0;
        let kSum = 0;
        for (const [i, j] of vertices) {
            jSum += j / N;
            kSum += (N - i - j) / N;
        }

        const cell = getSubchunkCell(jSum / vertices.length, kSum / vertices.length, subdivisions);
        return cell.subJ === subJ && cell.subK === subK;
    };

    const pushTriangle = (
        a: readonly [number, number],
        b: readonly [number, number],
        c: readonly [number, number],
    ) => {
        indices.push(
            getVertexIndex(a[0], a[1]),
            getVertexIndex(b[0], b[1]),
            getVertexIndex(c[0], c[1]),
        );
    };

    const padding = 2;
    const jMin = Math.max(0, Math.floor((subJ / subdivisions) * N) - padding);
    const jMax = Math.min(N, Math.ceil((Math.min(subdivisions, subJ + 2) / subdivisions) * N) + padding);
    const kMin = Math.max(0, Math.floor((subK / subdivisions) * N) - padding);
    const kMax = Math.min(N, Math.ceil((Math.min(subdivisions, subK + 2) / subdivisions) * N) + padding);

    for (let j = jMin; j <= jMax; j++) {
        for (let k = kMin; k <= kMax; k++) {
            const i = N - j - k;
            if (i < 0) continue;

            const t0: readonly [number, number] = [i, j];
            const t1: readonly [number, number] = [i + 1, j];
            const t2: readonly [number, number] = [i, j + 1];
            if (k >= 1 && shouldInclude([t0, t1, t2])) {
                pushTriangle(t0, t1, t2);
            }

            if (k >= 2) {
                const t3: readonly [number, number] = [i + 1, j + 1];
                if (shouldInclude([t3, t2, t1])) {
                    pushTriangle(t3, t2, t1);
                }
            }
        }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(positions), 3));
    const indexArray = positions.length / 3 <= 65_535
        ? Uint16Array.from(indices)
        : Uint32Array.from(indices);
    geo.setIndex(new THREE.BufferAttribute(indexArray, 1));
    geo.computeBoundingSphere();
    return geo;
}

function getSubchunkCell(
    baryJ: number,
    baryK: number,
    subdivisions: number,
): IcosphereSubchunkCoord {
    let subJ = Math.min(subdivisions - 1, Math.max(0, Math.floor(baryJ * subdivisions)));
    let subK = Math.min(subdivisions - 1, Math.max(0, Math.floor(baryK * subdivisions)));

    while (subJ + subK >= subdivisions) {
        const jFrac = baryJ * subdivisions - subJ;
        const kFrac = baryK * subdivisions - subK;
        if (jFrac < kFrac) subJ--;
        else subK--;
    }

    return { subJ, subK };
}
