import assert from 'node:assert/strict';
import { createWorld } from 'koota';
import { Vector3 } from 'three';
import { CharacterRef, type Character } from '../core/traits/CharacterRef';
import { IsPlayer } from '../core/traits/IsPlayer';
import { updateTpsPlayerMovement, resetTpsPlayerMovementState } from '../core/systems/updateTpsPlayerMovement';
import { startMovementBurst, applyMovementBurst } from '../features/player/movementBurst';
import { usePlayerDeathStore } from '../features/player/death/stores/usePlayerDeathStore';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import { useCharacterInputStore } from '../features/player/stores/useCharacterInputStore';
import { useProgressionStore } from '../features/progression/useProgressionStore';

import { useTouchInputStore } from '../features/player/stores/useTouchInputStore';

const world = createWorld();
const character = {
  up: new Vector3(0, 1, 0), planarForward: new Vector3(0, 0, -1), isProne: false,
  tryToggleProne() {}, tryJump() {}, move() {},
} as unknown as Character;
world.spawn(IsPlayer(), CharacterRef(character));
useSceneStore.setState({ currentScene: 'EMBER_PLANET' });
const snapshot = useProgressionStore.getState().snapshot;
useProgressionStore.setState({ snapshot: { ...snapshot, stats: { ...snapshot.stats, blinkDistance: 10 } } });
for (const reset of [
  resetTpsPlayerMovementState,
  () => { usePlayerDeathStore.setState({ status: 'dead' }); usePlayerDeathStore.setState({ status: 'alive' }); },
  () => { useSceneStore.setState({ currentScene: 'ENTRY' }); useSceneStore.setState({ currentScene: 'EMBER_PLANET' }); },
]) {
  resetTpsPlayerMovementState();
  useCharacterInputStore.getState().setInputs({ boost: true });
  updateTpsPlayerMovement(world, 1 / 60); // First tap belongs to the previous life.
  useProgressionStore.setState({ blinkReadyAt: 0 });
  startMovementBurst(new Vector3(1, 0, 0), 10, 100);
  reset();
  const movement = new Vector3();
  applyMovementBurst(movement, character.up, 1 / 60);
  assert.equal(movement.lengthSq(), 0, 'no burst can remain after reset');
  useCharacterInputStore.getState().setInputs({ boost: false });
  updateTpsPlayerMovement(world, 1 / 60);
  useCharacterInputStore.getState().setInputs({ boost: true });
  updateTpsPlayerMovement(world, 1 / 60);
  assert.equal(useProgressionStore.getState().blinkReadyAt, 0, 'old boost press cannot complete a new-life double tap');
}
resetTpsPlayerMovementState();
useProgressionStore.setState({ blinkReadyAt: 0, snapshot: { ...snapshot, stats: { ...snapshot.stats, blinkDistance: 10, blinkCooldownMs: 5000 } } });
useCharacterInputStore.getState().setInputs({ boost: true });
useTouchInputStore.getState().requestBlink();
updateTpsPlayerMovement(world, 1 / 60);
const readyAt = useProgressionStore.getState().blinkReadyAt;
assert.ok(readyAt > performance.now(), 'touch blink works while sprint is held');
assert.equal(useTouchInputStore.getState().blinkRequested, false, 'tap is consumed once');
useTouchInputStore.getState().requestBlink();
updateTpsPlayerMovement(world, 1 / 60);
assert.equal(useProgressionStore.getState().blinkReadyAt, readyAt, 'cooldown blocks repeated taps');
useTouchInputStore.getState().requestBlink();
useTouchInputStore.getState().reset();
assert.equal(useTouchInputStore.getState().consumeBlink(), false, 'hidden controls discard queued taps');
useTouchInputStore.getState().requestBlink();
resetTpsPlayerMovementState();
assert.equal(useTouchInputStore.getState().consumeBlink(), false, 'death/scene reset discards queued taps');
world.destroy();
console.log('TPS movement burst and double-tap reset passed');
