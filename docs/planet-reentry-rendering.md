# Planet reentry rendering investigation

Status: fixed and verified. Particle-owned Sprite buffers are isolated from the resident Canvas. See checkpoints 3–5 for cause, change and validation.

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

## Checkpoint 4: isolate particle-owned Sprite geometry

- Added a guarded Vite transform for the core-vfx Sprite construction site. Each sprite particle system clones the default Sprite geometry before any upload. Its existing `dispose()` now releases only its own buffers.
- Custom mesh geometry and materials retain their existing ownership and disposal behavior. Installed dependency files are not modified.
- The transform applies in development and production, independently of the optional VFX dormancy switch. A changed dependency construction site fails explicitly for review.
- Focused GPU regression: WebGPU and WebGL2 each passed three teardown cycles, retaining `[255, 0, 0, 255]` center pixels with no GPU validation errors. Caller-provided mesh geometry was not disposed.
- TypeScript build, ESLint on changed scripts/plugin, and the existing Vite dependency HTTP transform test passed. Full production build and repeated live Ember gameplay validation are running separately.

## Checkpoint 5: repeated actual gameplay verification

- Added `npm run test:planet-reentry`, a repeatable offline headless gameplay driver using the real entry button, death-overlay return button, landing preparation and resident Canvas. A read-only helper in the existing test bridge exposes the actual render state without importing a second optimized Fiber module.
- Fresh Vite server and headless Chrome, actual WebGPU, 960 × 640: initial Ember entry plus **two complete selection-return/reentry cycles** passed.
- All three entries: one controller, spawn ready, physics released, correct renderer, no GPU validation error. Actual screenshot world crops contained **98, 99 and 174** quantized colors, rather than the flat blue regression. Screenshots were visually inspected.
- No captured console errors or uncaught exceptions.
- Pixel assertions decode the composited CDP screenshot; reading a WebGPU canvas outside its render callback can return a cleared buffer and is not a valid screenshot oracle.
- `tsc -b`, the full production build, ESLint on changed plugin/tests/bridge, and the existing Vite dependency HTTP transform test passed. The focused particle disposal fixture passed on both WebGPU and WebGL2.
- This validates the reported rendering failure offline. Online authentication and multiplayer behavior were not exercised by this isolation run.

Evidence: [second entry after fix](validation/planet-reentry/ember-second-entry-after.png), [third entry after fix](validation/planet-reentry/ember-third-entry-after.png), [gameplay report](validation/planet-reentry/ember-webgpu-after.json), [WebGPU/WebGL2 lifecycle report](validation/planet-reentry/vfx-sprite-lifecycle-after.json).

Re-run from `frontend`:

```powershell
npm.cmd run test:vfx-sprite-lifecycle
# With npm.cmd run dev running on port 3000 in another terminal:
npm.cmd run test:planet-reentry
npm.cmd run build
```

`AUDIT_ORIGIN` overrides the gameplay server URL; `-- --snow` selects Snow and `-- --webgl` selects WebGL2. The focused lifecycle fixture starts its own isolated server/browser. All commits remain local; no push was performed.
