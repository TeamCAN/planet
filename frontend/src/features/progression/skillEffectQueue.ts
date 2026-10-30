import type { SkillCast } from './types';
import { applySkillReaction, clearSkillReactions } from './skillReactions';
import { useFireFieldFxStore } from '@/features/effects/fireField/useFireFieldFxStore';

const seen = new Set<string>();
const pending: SkillCast[] = [];
export function queueSkillEffect(event: SkillCast) {
  if (seen.has(event.id)) return;
  seen.add(event.id);
  if (seen.size > 512) seen.delete(seen.values().next().value!);
  // 보호막·처치 가속·수류탄 효과는 그리기와 별개로 받는 즉시 상태에 반영한다.
  applySkillReaction(event);
  pending.push(event);
  if (pending.length > 64) pending.shift();
}
export function drainSkillEffects() { return pending.splice(0); }
export function clearSkillEffects() {
  pending.length = 0; seen.clear(); clearSkillReactions(); useFireFieldFxStore.getState().clear();
}
