import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { buildPlanetColliderTiles } from '../features/planet/planetColliderGeometry';
import { getEmberTerrainChunks } from '../features/planet/ember/emberTerrain';

let nextTileId = 0;
const tiles = getEmberTerrainChunks().flatMap((chunk) => {
  const built = buildPlanetColliderTiles(chunk, nextTileId);
  nextTileId += built.length;
  return built;
});
const count = 1 + tiles.reduce((total, tile) => total + 1 + tile.indices.length * 3, 0);
const buffer = Buffer.alloc(count * 4);
let offset = 0;
const integer = (value: number) => { buffer.writeInt32BE(value, offset); offset += 4; };
const float = (value: number) => { buffer.writeFloatBE(value, offset); offset += 4; };
integer(tiles.length);
for (const tile of tiles) {
  integer(tile.indices.length / 3);
  for (const index of tile.indices) {
    for (let axis = 0; axis < 3; axis++) float(tile.vertices[index * 3 + axis]);
  }
}
const output = new URL('../../../backend/src/main/resources/ember-combat-terrain.bin.gz', import.meta.url);
writeFileSync(output, gzipSync(buffer));
console.log(`Exported ${tiles.length} Ember collider tiles`);
