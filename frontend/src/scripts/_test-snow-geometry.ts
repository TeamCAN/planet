// Measures full SnowGeometry build (indexer + noise + normals) at various details.
// Run via:  npx tsx src/scripts/_test-snow-geometry.ts
import { getSnowShellChunks } from '../features/planet/snow/geometry/SnowGeometry';

for (const N of [256, 384, 512, 768]) {
    // Force rebuild by toggling maxSnowHeight.
    const t0 = performance.now();
    const chunks = getSnowShellChunks({ detail: N, maxSnowHeight: 1.0 + Math.random() * 0.0001 });
    const t1 = performance.now();
    const totalV = chunks.reduce((sum, c) => sum + c.geometry.attributes.position.count, 0);
    const totalTri = chunks.reduce((sum, c) => sum + (c.geometry.index?.count ?? 0) / 3, 0);
    console.log(
        `detail=${N}: ${chunks.length} chunks  V=${totalV.toLocaleString()}  T=${totalTri.toLocaleString()}  total=${(t1 - t0).toFixed(0)}ms`,
    );
}
