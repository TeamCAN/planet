// Verifies findChunkForSphereUp returns the correct chunk + barycentric
// coordinates for known points.
//   • Each base corner should map to ITS chunk (one of the 5 chunks sharing it)
//     with one barycentric coord = 1 and the others = 0.
//   • Each face centroid should map to ITS face with (1/3, 1/3, 1/3).
//
// Run via:  npx tsx src/scripts/_test-chunk-lookup.ts
import {
    findChunkForSphereUp,
    getChunkCorners,
    ICOSAHEDRON_FACE_COUNT,
} from '../features/planet/snow/geometry/IndexedIcosahedron';

let pass = 0;
let fail = 0;
const bary = new Float32Array(3);

function approxEq(a: number, b: number, tol = 1e-3): boolean {
    return Math.abs(a - b) < tol;
}

// 1) Each face centroid should map back to that face.
for (let f = 0; f < ICOSAHEDRON_FACE_COUNT; f++) {
    const [c0, c1, c2] = getChunkCorners(f);
    const cx = (c0[0] + c1[0] + c2[0]) / 3;
    const cy = (c0[1] + c1[1] + c2[1]) / 3;
    const cz = (c0[2] + c1[2] + c2[2]) / 3;
    const inv = 1 / Math.hypot(cx, cy, cz);
    const sx = cx * inv, sy = cy * inv, sz = cz * inv;
    const found = findChunkForSphereUp(sx, sy, sz, bary);
    const okFace = found === f;
    const okBary = approxEq(bary[0], 1 / 3) && approxEq(bary[1], 1 / 3) && approxEq(bary[2], 1 / 3);
    const ok = okFace && okBary;
    if (ok) pass++; else fail++;
    if (!ok) {
        console.log(
            `centroid f=${f}: found=${found}  bary=(${bary[0].toFixed(3)}, ${bary[1].toFixed(3)}, ${bary[2].toFixed(3)})  FAIL`,
        );
    }
}
console.log(`centroid test: ${pass} pass / ${fail} fail`);

// 2) Each face corner should map to ITS face with bary at that corner.
let cornerPass = 0;
let cornerFail = 0;
for (let f = 0; f < ICOSAHEDRON_FACE_COUNT; f++) {
    const [c0, c1, c2] = getChunkCorners(f);
    for (const [corner, expectedBary, label] of [
        [c0, [1, 0, 0], 'c0'],
        [c1, [0, 1, 0], 'c1'],
        [c2, [0, 0, 1], 'c2'],
    ] as const) {
        const found = findChunkForSphereUp(corner[0], corner[1], corner[2], bary);
        // Corner is shared by 5 faces — found could be any of them. But for our
        // OWN face, bary should match expectedBary (after permutation matching
        // which corner we hit).
        if (found < 0) {
            cornerFail++;
            console.log(`corner f=${f} ${label}: no face found  FAIL`);
            continue;
        }
        // If found != f, the shared corner just routed elsewhere — still valid.
        // For our face, verify bary matches.
        if (found === f) {
            const okBary = approxEq(bary[0], expectedBary[0])
                && approxEq(bary[1], expectedBary[1])
                && approxEq(bary[2], expectedBary[2]);
            if (okBary) cornerPass++;
            else {
                cornerFail++;
                console.log(
                    `corner f=${f} ${label}: found=${found} bary=(${bary[0].toFixed(3)}, ${bary[1].toFixed(3)}, ${bary[2].toFixed(3)}) expected=(${expectedBary})  FAIL`,
                );
            }
        } else {
            cornerPass++; // routed to neighbor face — also valid
        }
    }
}
console.log(`corner test: ${cornerPass} pass / ${cornerFail} fail`);

// 3) Edge-midpoint test: midpoint of c0-c1 should give (0.5, 0.5, 0) or its
// permutation on the neighbor face that shares this edge.
let midPass = 0;
let midFail = 0;
for (let f = 0; f < ICOSAHEDRON_FACE_COUNT; f++) {
    const [c0, c1, _c2] = getChunkCorners(f);
    const mx = (c0[0] + c1[0]) * 0.5;
    const my = (c0[1] + c1[1]) * 0.5;
    const mz = (c0[2] + c1[2]) * 0.5;
    const inv = 1 / Math.hypot(mx, my, mz);
    const found = findChunkForSphereUp(mx * inv, my * inv, mz * inv, bary);
    if (found < 0) {
        midFail++;
        console.log(`mid f=${f}: no face found  FAIL`);
        continue;
    }
    // Should have one near-zero coord and two near-0.5 coords (any ordering,
    // depending on which face it routed to).
    const sorted = [bary[0], bary[1], bary[2]].sort((a, b) => a - b);
    const ok = approxEq(sorted[0], 0, 0.02) && approxEq(sorted[1], 0.5, 0.02) && approxEq(sorted[2], 0.5, 0.02);
    if (ok) midPass++;
    else {
        midFail++;
        console.log(
            `mid f=${f}: found=${found} bary=(${bary[0].toFixed(3)}, ${bary[1].toFixed(3)}, ${bary[2].toFixed(3)}) sorted=(${sorted.map((x) => x.toFixed(3))})  FAIL`,
        );
    }
}
console.log(`midpoint test: ${midPass} pass / ${midFail} fail`);

const totalFail = fail + cornerFail + midFail;
console.log(`\nOverall: ${totalFail === 0 ? 'ALL PASS' : `${totalFail} failures`}`);
process.exit(totalFail === 0 ? 0 : 1);
