import assert from 'node:assert/strict';
import { createEscapeMenuInput } from '../features/ui/escapeMenuInput';

for (const order of ['keydown-first', 'unlock-first', 'keyup-first']) {
  const input = createEscapeMenuInput(true);
  let transitions = 0;
  if (order === 'keydown-first' || order === 'keyup-first') {
    transitions += Number(input.escapeDown(order === 'keydown-first', true));
  }
  if (order === 'keyup-first') input.escapeUp();
  transitions += Number(input.pointerLockChanged(false, true));
  if (order === 'unlock-first') transitions += Number(input.escapeDown(false, true));
  input.escapeUp();
  assert.equal(transitions, 1, `${order}: one action per Escape`);
  assert.equal(input.escapeDown(false, true), true, `${order}: next Escape can close`);
}

for (const canOpen of [false, true]) {
  const input = createEscapeMenuInput(true);
  input.invalidateLockSession();
  assert.equal(input.pointerLockChanged(false, canOpen), false, 'invalidated release cannot reopen menu');
  input.escapeUp();
  assert.equal(input.pointerLockChanged(true, true), false);
  assert.equal(input.pointerLockChanged(false, true), true, 'new lock session can open menu');
}

const unlocked = createEscapeMenuInput(false);
assert.equal(unlocked.pointerLockChanged(false, true), false, 'duplicate unlock does nothing');
for (let attempt = 0; attempt < 20; attempt++) {
  assert.equal(unlocked.escapeDown(false, true), true);
  unlocked.escapeUp();
}
assert.equal(unlocked.escapeDown(false, false), false, 'blocked state ignores Escape');
const blocked = createEscapeMenuInput(true);
assert.equal(blocked.pointerLockChanged(false, false), false, 'blocked release does not open');
console.log('Escape menu input transition tests passed');
