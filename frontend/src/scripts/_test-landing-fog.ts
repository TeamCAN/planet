import assert from 'node:assert/strict';
import { createLandingFogState, updateLandingFog } from '../features/planet/snow/rendering/landingFog';
import { TRANSITION_MS } from '../scenes/stores/useEntryUiStore';

const launchEnd = TRANSITION_MS.planetLaunch;
const motion = { target: 2, version: 1, startedAt: 0 };
const defaults = {
  motion, enabled: true, gameplay: false, revealActive: false, transitionComplete: false,
};

// Keep the mask during flight, even if the previous loading session completed.
const normal = createLandingFogState();
assert.equal(updateLandingFog(normal, { ...defaults, now: 0 }), 0);
assert.equal(updateLandingFog(normal, { ...defaults, now: launchEnd, transitionComplete: true }), 1);
updateLandingFog(normal, { ...defaults, now: launchEnd, gameplay: true, revealActive: true });
const fading = updateLandingFog(normal, { ...defaults, now: launchEnd + 1000, gameplay: true });
assert(fading > 0 && fading < 0.4, 'Losing the reveal signal must not restore the mask');
assert.equal(updateLandingFog(normal, { ...defaults, now: launchEnd + 6000, gameplay: true }), 0);

// The prepared entry path can finish without the overlay publishing reveal.
const prepared = createLandingFogState();
updateLandingFog(prepared, { ...defaults, now: launchEnd, gameplay: true, transitionComplete: true });
assert.equal(updateLandingFog(prepared, { ...defaults, now: launchEnd + 6000, gameplay: true }), 0);

// No reveal or completion signal: the landing mask must still expire.
const missingSignal = createLandingFogState();
assert.equal(updateLandingFog(missingSignal, { ...defaults, now: launchEnd, gameplay: true }), 1);
updateLandingFog(missingSignal, { ...defaults, now: launchEnd + 2000, gameplay: true });
assert.equal(updateLandingFog(missingSignal, { ...defaults, now: launchEnd + 7000, gameplay: true }), 0);

// A blocked main thread skips the whole reveal window. One resumed frame suffices.
const stalled = createLandingFogState();
updateLandingFog(stalled, { ...defaults, now: launchEnd });
assert.equal(updateLandingFog(stalled, { ...defaults, now: launchEnd + 15000, gameplay: true }), 0);
assert.equal(updateLandingFog(createLandingFogState(), {
  ...defaults, now: launchEnd + 15000, gameplay: true,
}), 0, 'A component mounted after a stall must also clear');

// A new flight gets its own mask; cancellation and non-transition scenes clear it.
const nextMotion = { ...motion, version: 2, startedAt: 20000 };
assert.equal(updateLandingFog(stalled, {
  ...defaults, motion: nextMotion, now: 20000 + launchEnd,
}), 1);
assert.equal(updateLandingFog(stalled, {
  ...defaults, motion: { ...nextMotion, target: 1 }, now: 20000 + launchEnd,
}), 0);
assert.equal(updateLandingFog(stalled, {
  ...defaults, motion: nextMotion, enabled: false, now: 20000 + launchEnd,
}), 0);

console.log('Landing fog: reveal, missing signals, stalled frames, cancellation and re-entry passed');
