import assert from 'node:assert/strict';
import { useSpawnStore } from '../features/spawn/stores/useSpawnStore';
import { useEntryUiStore } from '../scenes/stores/useEntryUiStore';
import {
  completeEntryPlanetMotion,
  getEntryPlanetMotion,
  setEntryPlanetMotionTarget,
  syncEntryPlanetMotionForScene,
  waitForEntryPlanetMotion,
} from '../scenes/entry/entryPlanetTransitionState';

async function main() {
  setEntryPlanetMotionTarget('entry');
  syncEntryPlanetMotionForScene('PLANET_SELECT');
  assert.equal(getEntryPlanetMotion().target, 1, 'Restored selection must not drift back toward Entry');
  const restoredVersion = getEntryPlanetMotion().version;
  syncEntryPlanetMotionForScene('PLANET_SELECT');
  assert.equal(getEntryPlanetMotion().version, restoredVersion, 'Repeated scene sync must not restart motion');
  setEntryPlanetMotionTarget('launch');
  syncEntryPlanetMotionForScene('PLANET');
  assert.equal(getEntryPlanetMotion().target, 2, 'Gameplay must preserve the completed landing motion');
  syncEntryPlanetMotionForScene('SESSION_SELECT');
  assert.equal(getEntryPlanetMotion().target, 1, 'Direct session selection uses the centered lobby pose');
  syncEntryPlanetMotionForScene('ENTRY');
  assert.equal(getEntryPlanetMotion().target, 0, 'Entry restores its own pose');

  const spawn = useSpawnStore.getState();
  let notifications = 0;
  const unsubscribe = useSpawnStore.subscribe((state) => {
    notifications += 1;
    if (state.landingPosition) assert.deepEqual(state.physicsAnchor, state.landingDirection);
  });
  spawn.setLandingPlan({ direction: [0, 1, 0], position: [0, 500, 0] });
  assert.equal(notifications, 1, 'A landing plan must be published atomically');
  unsubscribe();
  const firstId = useSpawnStore.getState().landingPlanId;
  spawn.setLandingCamera({ position: [1, 510, 0], lookAt: [0, 500, 0], up: [0, 1, 0] });
  spawn.consumeLandingDirection();
  spawn.consumeLandingPosition();
  assert.equal(useSpawnStore.getState().landingPlanId, firstId, 'Handoff must not remount the player');
  const entry = useEntryUiStore.getState();
  entry.resetResources();
  entry.setResourcesReady(true);
  entry.setResourcesReady(false);
  assert.equal(useEntryUiStore.getState().hasPreparedResources, true, 'Return keeps the prepared gameplay tree resident');
  assert.equal(useEntryUiStore.getState().resourcesReady, false, 'The next landing must finish preparation again');
  assert.equal(useSpawnStore.getState().landingPlanId, firstId, 'Invalidating readiness must not remount the player on Entry');
  spawn.clearLandingPlan();
  assert.equal(useSpawnStore.getState().landingCamera, null, 'Return clears the old camera');
  spawn.setLandingPlan({ direction: [1, 0, 0], position: [510, 0, 0] });
  assert.equal(useSpawnStore.getState().landingPlanId, firstId + 1, 'Re-entry gets a fresh player');
  assert.deepEqual(useSpawnStore.getState().landingPosition, [510, 0, 0]);
  entry.setResourcesReady(true);
  assert.equal(useEntryUiStore.getState().resourcesReady, true, 'The next prepared landing becomes selectable');
  entry.resetResources();
  assert.equal(useEntryUiStore.getState().hasPreparedResources, false, 'Canvas disposal clears residency history');

  const originalFrame = globalThis.requestAnimationFrame;
  const frames: FrameRequestCallback[] = [];
  globalThis.requestAnimationFrame = (callback) => { frames.push(callback); return frames.length; };
  const tick = async () => {
    const pending = frames.splice(0);
    pending.forEach((callback) => callback(performance.now()));
    await Promise.resolve();
    await Promise.resolve();
  };
  try {
    for (const target of ['return', 'launch', 'return', 'launch'] as const) {
      const version = setEntryPlanetMotionTarget(target);
      let finished = false;
      const transition = waitForEntryPlanetMotion(version).then(() => { finished = true; });
      await tick();
      assert.equal(finished, false, 'A timer/frame alone cannot complete the transition');
      completeEntryPlanetMotion(version - 1);
      await tick();
      assert.equal(finished, false, 'Old completion signals must be ignored');
      completeEntryPlanetMotion(version);
      await tick();
      assert.equal(finished, false, 'Allow the final rendered frame before switching scenes');
      await tick();
      await transition;
      assert.equal(finished, true);
    }
    const cancelled = waitForEntryPlanetMotion(setEntryPlanetMotionTarget('launch'));
    const rejection = assert.rejects(cancelled, /superseded/);
    setEntryPlanetMotionTarget('select');
    await tick();
    await rejection;
  } finally {
    globalThis.requestAnimationFrame = originalFrame;
  }
  console.log('PASS: atomic re-entry plans, camera reset, rendered transition completion, cancellation');
}

void main();
