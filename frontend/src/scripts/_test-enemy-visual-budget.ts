import assert from 'node:assert/strict';
import { VisualUpdateBudget, visualAnimationInterval } from '../features/player/visualAnimationLod';
for (const [distance, expected] of [[20, 60], [80, 30], [160, 15]]) {
  const budget = new VisualUpdateBudget();
  let physicsFrames = 0, visuals = 0;
  for (let frame = 0; frame < 60; frame++) {
    physicsFrames++;
    if (budget.consume(1 / 60, visualAnimationInterval(distance ** 2))) visuals++;
  }
  assert.equal(physicsFrames, 60); assert.equal(visuals, expected);
}
const hit = new VisualUpdateBudget();
assert.equal(hit.consume(0.001, 1 / 15), false);
assert.equal(hit.consume(0.001, 1 / 15, true), true);
assert.equal(hit.consume(0.001, 1 / 15), false);
assert.equal(hit.consume(0, 0), true);
const bar = new VisualUpdateBudget(); let samples = 0;
for (let frame = 0; frame < 60; frame++) if (bar.consume(1 / 60, .1)) samples++;
assert.equal(samples, 10);
console.log('Enemy visual cadence 60/30/15Hz, immediate hit refresh and hidden health bar 10Hz passed');
