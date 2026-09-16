import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import Geometry from '../features/planet/Geometry';
// Export the exact static terrain collider triangles used by the client. Re-run whenever
// Geometry or planetSettings changes; this is a build asset, never supplied by a player.
const tiles = [...new Geometry().planetColliderTiles.map(({ vertices, indices }) => ({ vertices, indices }))];
const count = 1 + tiles.reduce((n, t) => n + 1 + t.indices.length * 3, 0);
const buffer = Buffer.alloc(count * 4);
let offset = 0;
const integer = (n: number) => { buffer.writeInt32BE(n, offset); offset += 4; };
const float = (n: number) => { buffer.writeFloatBE(n, offset); offset += 4; };
integer(tiles.length);
for (const tile of tiles) {
  integer(tile.indices.length / 3);
  for (const i of tile.indices) for (let axis = 0; axis < 3; axis++) float(tile.vertices[i * 3 + axis]);
}
const output = new URL('../../../backend/src/main/resources/combat-terrain.bin.gz', import.meta.url);
writeFileSync(output, gzipSync(buffer));
console.log('Exported', tiles.length, 'tiles;', buffer.length, 'uncompressed bytes.');
