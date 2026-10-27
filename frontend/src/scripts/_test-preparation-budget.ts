import assert from 'node:assert/strict';
import { createPreparationBudget } from '../features/graphic/gpuPreparation/preparationBudget';

let time = 0;
let yields = 0;
let paced = false;
const checkpoint = createPreparationBudget({
  now: () => time,
  yieldTask: async () => { yields += 1; time += 16; },
  paced: () => paced,
});

for (let i = 0; i < 3; i++) {
  time += 1;
  await checkpoint(true);
}
assert.equal(yields, 0, 'Cheap batches share a frame');
await checkpoint(true);
assert.equal(yields, 1, 'Submission cap prevents unbounded GPU queue growth');
time += 8;
await checkpoint(true);
assert.equal(yields, 2, 'Expensive work yields at the time budget');
paced = true;
await checkpoint(true);
assert.equal(yields, 3, 'Background pacing keeps a yield between batches');
time += 100;
await checkpoint(false);
assert.equal(yields, 3, 'Finished preparation does not wait an extra frame');
console.log('PASS: preparation time budget, submission cap, background pacing and no trailing wait');
