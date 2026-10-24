import type { PlanetColliderTile } from '@/features/planet/planetColliderGeometry';

export interface UnitDirection { x: number; y: number; z: number }
interface Node {
  min: number[]; max: number[]; angularRadius: number;
  entries?: number[]; left?: Node; right?: Node;
}

// 구면 cap을 포함하는 방향 공간 AABB로 후보 축소 후 기존 dot 판정 유지
export class TerrainTileIndex {
  private root?: Node;
  private tiles: readonly PlanetColliderTile[];
  private radius: number;
  lastCandidates = 0;
  constructor(tiles: readonly PlanetColliderTile[], radius: number) {
    this.tiles = tiles;
    this.radius = radius;
    const build = (entries: number[]): Node => {
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      let angularRadius = 0;
      for (const i of entries) {
        const tile = tiles[i];
        angularRadius = Math.max(angularRadius, tile.angularRadius);
        for (let axis = 0; axis < 3; axis++) {
          min[axis] = Math.min(min[axis], tile.centerDirection[axis]);
          max[axis] = Math.max(max[axis], tile.centerDirection[axis]);
        }
      }
      const node: Node = { min, max, angularRadius };
      if (entries.length <= 16) node.entries = entries;
      else {
        let axis = 0;
        for (let a = 1; a < 3; a++) if (max[a] - min[a] > max[axis] - min[axis]) axis = a;
        entries.sort((a, b) => tiles[a].centerDirection[axis] - tiles[b].centerDirection[axis]);
        const mid = entries.length >>> 1;
        node.left = build(entries.slice(0, mid)); node.right = build(entries.slice(mid));
      }
      return node;
    };
    if (tiles.length) this.root = build(tiles.map((_, i) => i));
  }

  select(anchors: readonly UnitDirection[], distance: number, sorted = true): number[] {
    this.lastCandidates = 0;
    if (!this.root || !anchors.length) return [];
    const selected: { index: number; score: number }[] = [];
    const activeAngle = distance / this.radius;
    const score = (tile: PlanetColliderTile) => {
      let best = -1;
      for (const a of anchors) best = Math.max(best, tile.centerDirection[0] * a.x + tile.centerDirection[1] * a.y + tile.centerDirection[2] * a.z);
      return best;
    };
    const visit = (node: Node) => {
      const angle = activeAngle + node.angularRadius;
      const chordSq = angle >= Math.PI ? 4 : 2 - 2 * Math.cos(angle);
      if (!anchors.some(a => {
        const dx = Math.max(node.min[0] - a.x, 0, a.x - node.max[0]);
        const dy = Math.max(node.min[1] - a.y, 0, a.y - node.max[1]);
        const dz = Math.max(node.min[2] - a.z, 0, a.z - node.max[2]);
        return dx * dx + dy * dy + dz * dz <= chordSq + 1e-12;
      })) return;
      if (node.entries) for (const index of node.entries) {
        this.lastCandidates++;
        const tile = this.tiles[index], value = score(tile);
        if (value >= Math.cos(activeAngle + tile.angularRadius)) selected.push({ index, score: value });
      }
      else { visit(node.left!); visit(node.right!); }
    };
    visit(this.root);
    if (!selected.length) {
      let nearest = 0, best = -Infinity;
      for (let i = 0; i < this.tiles.length; i++) {
        const value = score(this.tiles[i]);
        if (value > best) { nearest = i; best = value; }
      }
      return [this.tiles[nearest].id];
    }
    selected.sort(sorted ? (a, b) => b.score - a.score || a.index - b.index : (a, b) => a.index - b.index);
    return selected.map(entry => this.tiles[entry.index].id);
  }
}
