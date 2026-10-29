# Ember respawn visibility

## Cause

EmberPlanetScene retains PlayerRenderer during respawn and sets spawnPending
while the new position is resolved. The visual root is hidden during this time.
prepareInvisiblePlayerReveal temporarily shows that root for a two-frame shader
warmup, then restores the visibility captured at the start of preparation.

If spawn resolution finishes before warmup, React has already changed the root
visibility to true. Warmup then restores the stale false value. Later renders
with the same visible prop do not repair the imperative change, leaving the
local character hidden.

## Checkpoints

1. Add a regression that resolves spawning before either warmup frame. Confirm
   the existing implementation fails with root.visible false after completion.
2. Restore current visibility through a getter backed by the latest committed
   active/spawnPending props. Update the ref in a layout effect so cancellation
   and asynchronous completion both read the current state.
3. Cover completion and cancellation before/after each scheduled frame, visible
   and hidden destinations, scale/light restoration, and cancelled callbacks.

## Validation

- `npx.cmd tsx src/scripts/_test-player-reveal-cancellation.ts`: passed after fix;
  the respawn regression failed before fix.
- `npx.cmd tsx src/scripts/_test-loading-metrics.ts`: passed.
- `npx.cmd tsc -b`: passed.
- ESLint on the two changed player files and regression script: passed.
- `git diff --check`: passed.

These checks exercise the real reveal helper with a controlled frame scheduler.
An end-to-end Ember gameplay session was not run. In-game follow-up should
cover repeated death/respawn, movement and shooting after respawn, and leaving
the planet while respawn preparation is in progress.
