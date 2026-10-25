import { create } from 'zustand';
import type { Vector3 } from 'three';
import type { PlayerDamageKind } from '@/features/network/types';

export const DAMAGE_FEEDBACK_DURATION_MS = 800;
export const REAR_HIT_FLASH_MS = 200;
const MERGE_COSINE = Math.cos(Math.PI / 6);

export interface DamageFeedback {
  direction: Vector3 | null;
  damage: number;
  kind: PlayerDamageKind | null;
  createdAt: number;
}

interface DamageFeedbackState {
  hits: DamageFeedback[];
  rearHitUntil: number;
  push: (hit: DamageFeedback, rearHit?: boolean) => void;
  clear: () => void;
}

export const useDamageFeedbackStore = create<DamageFeedbackState>((set) => ({
  hits: [],
  rearHitUntil: 0,
  push: (hit, rearHit = false) => set(state => {
    const hits = state.hits.filter(previous => hit.createdAt - previous.createdAt < DAMAGE_FEEDBACK_DURATION_MS);
    const index = hits.findIndex(previous => previous.direction && hit.direction
      ? previous.direction.dot(hit.direction) >= MERGE_COSINE
      : previous.direction === null && hit.direction === null);
    const previous = index < 0 ? undefined : hits.splice(index, 1)[0];
    hits.push({ ...hit, direction: hit.direction?.clone() ?? null,
      damage: Math.min(200, hit.damage + (previous?.damage ?? 0)) });
    return { hits: hits.slice(-3), rearHitUntil: rearHit
      ? Math.max(state.rearHitUntil, hit.createdAt + REAR_HIT_FLASH_MS) : state.rearHitUntil };
  }),
  clear: () => set(state => state.hits.length || state.rearHitUntil ? { hits: [], rearHitUntil: 0 } : state),
}));
