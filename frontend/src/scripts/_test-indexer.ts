// Sanity check for the deterministic indexed icosphere builder.
// Run via:  npx tsx src/scripts/_test-indexer.ts
import { buildIndexedIcosphere } from '../features/planet/snow/geometry/IndexedIcosahedron';

const PLANET_R = 500;

let pass = 0;
let fail = 0;

for (const N of [256, 384, 512, 768, 1024]) {
    const t0 = performance.now();
    const geo = buildIndexedIcosphere(PLANET_R, N);
    const t1 = performance.now();
    const expectedV = 12 + 30 * (N - 1) + 10 * (N - 1) * (N - 2);
    const expectedTri = 20 * N * N;
    const actualV = geo.attributes.position.count;
    const actualTri = (geo.index?.count ?? 0) / 3;

    // Range check: every vertex should be at length ≈ PLANET_R.
    const pos = geo.attributes.position.array as Float32Array;
    let minLen = Infinity;
    let maxLen = -Infinity;
    for (let i = 0; i < pos.length; i += 3) {
        const len = Math.hypot(pos[i], pos[i + 1], pos[i + 2]);
        if (len < minLen) minLen = len;
        if (len > maxLen) maxLen = len;
    }
    const radialOk = Math.abs(minLen - PLANET_R) < 0.01 && Math.abs(maxLen - PLANET_R) < 0.01;

    // Index range check: every index < V.
    const idx = geo.index!.array as Uint32Array;
    let maxIdx = 0;
    for (let i = 0; i < idx.length; i++) if (idx[i] > maxIdx) maxIdx = idx[i];
    const idxOk = maxIdx === actualV - 1;

    const ok = actualV === expectedV && actualTri === expectedTri && radialOk && idxOk;
    if (ok) pass++; else fail++;
    console.log(
        `N=${String(N).padStart(4)}  V=${actualV}/${expectedV}  T=${actualTri}/${expectedTri}  ` +
        `radial=[${minLen.toFixed(3)}, ${maxLen.toFixed(3)}]  maxIdx=${maxIdx}/${actualV - 1}  ` +
        `${ok ? 'OK' : 'FAIL'}  (${(t1 - t0).toFixed(1)}ms)`,
    );
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
