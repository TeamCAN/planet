import type { Sphere } from 'three';

export interface ResidentIceChunk { sourceIndex: number; bounds: Sphere }
export function selectIceEvictions(chunks: readonly ResidentIceChunk[], supports: readonly Sphere[], pinned: readonly number[]): number[] {
  return chunks.filter(chunk => !pinned.includes(chunk.sourceIndex) && !supports.some(s => s.intersectsSphere(chunk.bounds))).map(chunk => chunk.sourceIndex);
}
