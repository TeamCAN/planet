import assert from 'node:assert/strict';
import { snowballSettings } from '@/features/snowball/constants';
import {
  calculateSnowballRadius,
  calculateSnowballScoreValue,
  INITIAL_SNOWBALL_SCORE,
} from '@/features/snowball/score';
import { useSnowballStore } from '@/features/snowball/stores/useSnowballStore';
import { calcImpactHillDropScore } from '@/features/snowball/utils/calcRemoteHitDamage';

assert.equal(calculateSnowballScoreValue(0.5), 50);
assert.equal(calculateSnowballScoreValue(3), 300);
assert.equal(Math.round(calculateSnowballScoreValue(1)), 111);
assert.equal(Math.round(calculateSnowballScoreValue(2)), 213);
assert.equal(Math.round(calculateSnowballScoreValue(5)), 450);

for (const score of [50, 51, 60, 75, 100, 150, 300, 450, 600]) {
  const radius = calculateSnowballRadius(score);
  assert.ok(Math.abs(calculateSnowballScoreValue(radius) - score) < 1e-9);

  const damagedScore = Math.max(
    INITIAL_SNOWBALL_SCORE,
    score * (1 - snowballSettings.targetDamageRatio),
  );
  const actualDamage = score - damagedScore;
  if (damagedScore > INITIAL_SNOWBALL_SCORE) {
    assert.ok(Math.abs(actualDamage / score - snowballSettings.targetDamageRatio) < 1e-12);
  }
  assert.equal(calcImpactHillDropScore(actualDamage), actualDamage * 0.5);
  assert.ok(Math.abs(calculateSnowballRadius(damagedScore + actualDamage) - radius) < 1e-9);
}

const store = useSnowballStore.getState();
store.resetLocalSnowball();
store.setScore(80);
assert.equal(useSnowballStore.getState().score, 80);
assert.ok(Math.abs(useSnowballStore.getState().radius - calculateSnowballRadius(80)) < 1e-12);
store.queueScoreReward(2);
store.queueScoreReward(3);
assert.equal(useSnowballStore.getState().consumeScoreReward(), 5);
assert.equal(useSnowballStore.getState().consumeScoreReward(), 0);

console.log('PASS: score-authoritative snowball progression');
