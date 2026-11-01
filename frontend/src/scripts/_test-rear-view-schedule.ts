import assert from 'node:assert/strict';
import { RearViewUpdateSchedule } from '../features/camera/rearView/rearViewUpdateSchedule';
import { hasShadowFrameWork, markShadowFrameWork } from '../features/shadow/shadowFrameWork';
const simulate = (stagger: boolean) => {
  const scheduler = new RearViewUpdateSchedule(50);
  let updates = 0, overlaps = 0;
  const costs: number[] = [];
  for (let frame = 0; frame < 100; frame++) {
    const now = frame * 10, shadow = frame % 2 === 0;
    const update = scheduler.shouldUpdate(now, stagger && shadow);
    if (update) { scheduler.didUpdate(now); updates++; if (shadow) overlaps++; }
    costs.push(5.6 + (shadow ? 3 : 0) + (update ? 3.8 : 0));
  }
  costs.sort((a, b) => a - b);
  return { updates, overlaps, p95: costs[94] };
};
const old = simulate(false), staggered = simulate(true);
assert.equal(old.updates, 20); assert.equal(staggered.updates, 20, 'deferrals do not accumulate into a lower refresh rate');
assert.equal(staggered.overlaps, 1, 'first image is immediate, subsequent periodic work uses the free frame');
assert(staggered.p95 < old.p95, 'same workload can have a lower tail when spread across frames');
const scheduler = new RearViewUpdateSchedule(50);
assert(scheduler.shouldUpdate(0, true)); scheduler.didUpdate(0);
assert(!scheduler.shouldUpdate(50, true));
assert(scheduler.shouldUpdate(60, true), 'continuous shadow work can delay at most one attempt');
scheduler.didUpdate(60); assert(scheduler.needsUpdate(100), 'preserve the original deadline after a short defer');
assert(scheduler.shouldUpdate(130, true), 'already late frames must catch up instead of deferring again');
scheduler.invalidate(); assert(scheduler.shouldUpdate(61, true), 'resume never displays an invalid cached image');
const one = {}, two = {}; markShadowFrameWork(one, 1, true);
assert(hasShadowFrameWork(one, 1)); assert(!hasShadowFrameWork(one, 2)); assert(!hasShadowFrameWork(two, 1));
markShadowFrameWork(one, 2, false); assert(!hasShadowFrameWork(one, 2));
console.log('Rear view cadence, bounded deferral, first image/resume and renderer frame isolation passed', { old, staggered });
