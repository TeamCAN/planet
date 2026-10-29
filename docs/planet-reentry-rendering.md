# Planet reentry rendering investigation

## Baseline

- Base: fetched `origin/dev`, `dbb1e39b`.
- Branch: `fix/planet-reentry-rendering/donghyeok`, created with `git checkout -b` in the existing checkout.
- Scope: planet → selection → planet sometimes shows only a light-blue screen.
- Local checkpoint commits only; do not push.

## Logic traced before browser reproduction

1. `App` keeps `PlanetBackground` and its Canvas mounted across selection and gameplay.
2. `PlayerDeathOverlayHost` covers the screen, disconnects networking, clears the landing plan, freezes gameplay, then changes to selection.
3. `PlanetSelectScreen` creates a new spawn plan, waits for landing resources and camera, runs the flight, then changes the gameplay scene.
4. `PlanetBackground.Scene` keys gameplay systems by `landingPlanId`. `LobbyReadySignal` waits for colliders, shaders, player preparation and scene progress before preparing the landing view.
5. The resident Canvas background is `#78b9f2`. Seeing that color alone is a symptom; it does not identify whether the cause is a missing scene, camera state or a render failure.

## Checkpoint 1: initial headless reproduction

Actual headless Chrome with WebGPU, Vite at `127.0.0.1:3011`, 960 × 640.
No backend was listening locally. Selection was opened through the development scene store, and the supported offline access state was selected. This is a rendering isolation run, not an online authentication/session test.

- Snow → selection → Snow completed both entries with a visible terrain/player screenshot.
- Both entries: `spawn=ready`, `revealed=true`, `frozen=false`, one character controller, renderer `webgpu`.
- No captured console errors or uncaught exceptions in this run.
- Death was triggered through the existing gameplay test bridge; return used the real death-overlay button. The exploratory driver initially clicked before that button became enabled, so the return click was repeated after enablement.
- The temporary zero-controller state during new spawn preparation recovered to one controller. It is not sufficient evidence of a bug.

Exploratory scripts, state snapshots and screenshots are in ignored `backend/build/`. Product source is unchanged at this checkpoint. Next: Ember reentry and transitions between different planets; then online/session-specific reproduction if needed. Do not claim the reported bug fixed or reproduced from the passing Snow case.

## Checkpoint 2: reported Ember path reproduced

The user confirmed the failing path is Ember → selection → Ember.

- Actual WebGPU, offline rendering isolation, same resident Canvas.
- First Ember entry renders terrain and player.
- Second Ember entry renders HUD and the rear-view border over the flat light-blue Canvas background, with no terrain or player visible.
- Both entries report `spawn=ready`, `revealed=true`, `frozen=false`, `shaders=complete` and one controller. No captured console errors or uncaught exceptions.
- Repeated with a 3.5-second delay after readiness: the second entry still shows the flat background. Named planet transforms return to identity, the gameplay-background group is visible, and the player-visual group is visible.
- Therefore readiness flags alone cannot detect this regression. A real image/render-output assertion is needed.
- Offline reproduction establishes that a server connection failure is not required to trigger the symptom. It does not validate online session handling.

Evidence: [first entry](validation/planet-reentry/ember-first-entry.png), [second entry](validation/planet-reentry/ember-second-entry.png), [state report](validation/planet-reentry/ember-webgpu-before.json). Root cause remains under investigation; no production fix has been applied yet.

## Checkpoint 3: root cause and failing GPU regression

- WebGPU validation scopes around live reentry frames report `Buffer ... used in submit while destroyed`. Runtime console collection alone missed these GPU validation failures.
- Labeling resident geometry buffers identified the destroyed buffer as a Sprite interleaved vertex/UV buffer.
- `core-vfx@0.5.0` creates a `THREE.Sprite` when no custom geometry is provided. Three r182 shares that default geometry across Sprite instances. `VFXParticleSystem.dispose()` disposes it because `normalizedProps.geometry` is empty.
- Ember gameplay systems unmount/recreate across return and the new landing plan. Disposing their sprite particle systems therefore destroys GPU buffers also used by retained sprites. Existing WebGPU draw bindings then reference destroyed buffers, invalidating frame submissions.
- Disabling rear view did not repair the image. Replacing live Sprite geometry with independent clones removed the GPU validation error and immediately restored terrain and player rendering without reconnecting or respawning.
- Added `npm run test:vfx-sprite-lifecycle`: real particle-system disposal followed by rendering a retained sprite, checking GPU validation and red center pixels across three teardown cycles. Before the fix, WebGPU fails on cycle 1 with the same destroyed-buffer validation error.
