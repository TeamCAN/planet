import { create } from 'zustand';
import type { SkillCast } from '@/features/progression/types';

// Match the server's live field limit; unrelated short skill flashes cannot evict fields.
export const FIRE_FIELD_LIMIT = 32;
export interface FireFieldFx {
  id: string;
  origin: SkillCast['origin'];
  radius: number;
  startedAt: number;
  durationMs: number;
}
interface FireFieldFxState {
  fields: FireFieldFx[];
  addField: (event: SkillCast, now?: number) => void;
  drainExpired: (now: number) => void;
  clear: () => void;
}
export const useFireFieldFxStore = create<FireFieldFxState>((set, get) => ({
  fields: [],
  addField: (event, now = performance.now()) => {
    const durationMs = event.targets[0]?.x;
    if (event.skillId !== 'INFERNO' || !Number.isFinite(event.radius) || event.radius <= 0
      || !Number.isFinite(durationMs) || durationMs <= 0) return;
    set(state => ({ fields: [...state.fields.filter(field => field.id !== event.id).slice(-(FIRE_FIELD_LIMIT - 1)),
      { id: event.id, origin: { ...event.origin }, radius: event.radius, startedAt: now, durationMs }] }));
  },
  drainExpired: now => {
    if (get().fields.every(field => now - field.startedAt < field.durationMs)) return;
    set(state => ({ fields: state.fields.filter(field => now - field.startedAt < field.durationMs) }));
  },
  clear: () => set({ fields: [] }),
}));
