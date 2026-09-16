import type { SkillCast } from './types';

const seen = new Set<string>();
const pending: SkillCast[] = [];
export function queueSkillEffect(event: SkillCast) {
  if (seen.has(event.id)) return;
  seen.add(event.id);
  if (seen.size > 512) seen.delete(seen.values().next().value!);
  pending.push(event);
  if (pending.length > 64) pending.shift();
}
export function drainSkillEffects() { return pending.splice(0); }
export function clearSkillEffects() { pending.length = 0; seen.clear(); }
