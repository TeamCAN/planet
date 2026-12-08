# TPS first-use stutter investigation — 2026-10-31

Local Vite development server, actual backend session, fresh temporary guest,
headless Chrome, WebGPU, 960 × 640. CPU samples, rAF intervals, render-object
timings, pipeline creation/cache keys, generated WGSL, and GPU queue fences were
captured together. No other GPU test or source edit ran during each gameplay capture.

## Confirmed causes

- Landing preparation included `planet-select-camera-fill`, which disappears in
  gameplay. The changed light list invalidated prepared shader keys.
- Changing the constructor arguments of the R3F fog element replaced the Fog
  instance at the lobby/gameplay transition, invalidating the cached fog node.
- `WorldTick(active=false)` skipped planet bounce material injection. The first
  active frame replaced the material graphs after preparation. Matching cameras,
  contexts, fog and lights but changed material keys/WGSL confirmed this cause.
- The rear camera and dormant effect pools were not prepared in the same state
  as the first live rear pass. Hidden nested groups must also be exposed within
  the synchronous preparation scope, with all mutations restored before awaiting.
- Enemy and remote-player models could mount after preparation. In particular,
  the server may spawn enemies only after the first player transform. A hidden
  visual prototype now prepares the enemy model without simulating an enemy.
- Character colors created separate constant-color shader graphs. They now use
  material color uniforms and one shared graph; per-model blink/hit state stays
  independent. Resident wind and grenade/weapon visuals also prepare before use.

## Scope and loading

Preparation targets opted-in resident visuals in four-mesh batches with an 8 ms
yield budget. The main landing camera and retained rear camera use the final
light/fog/material state. Gameplay simulation and network transform sending
remain gated by gameplay activation. Grenades reuse their prepared geometry and
material. Changing character colors no longer adds shader variants to preload.

## Measurements

These are diagnostic samples, not controlled performance benchmarks: live room
population, spawn position, driver compilation and development overhead vary.
The early `stutter-detail` capture had a maximum post-entry rAF gap of 8616.8 ms
and entry time of 37.78 s. After light/fog/bounce fixes alone, a 1227.8 ms gap
remained. After rear-pool preparation, a 677.8 ms gap remained. Uniform character
colors removed the first-rifle-aim spike; the enemy prototype removed the
remaining first enemy-model compilation in the subsequent capture.

Final `stutter-final-validation` sample:

| Window | Maximum rAF interval | New pipelines | Intervals ≥ 1 s |
| --- | ---: | ---: | ---: |
| Activation/handoff included (22.22 s) | 511.0 ms | 11 | 0 |
| World reveal onward (20.94 s) | 144.4 ms | 0 | 0 |

Entry took 33.75 s in this sample. All grenade/rifle input markers and the final
snapshot were alive. The remaining 511/438.9/344.5 ms intervals occur during
handoff before the `world reveal started` marker, and are not claimed fixed.
The final 144.4 ms interval occurs at capture shutdown; the sampling window also
includes CPU-profiler stop/serialization overhead. Longer interactive testing is
still needed to establish whether residual intermittent gameplay hitches remain.

Raw captures and Chrome CPU profiles are stored outside the repository under
`C:/Users/jino9/.codex/visualizations/2026/10/31/01a19019-120f-7863-89c2-630989eb7b2c/stutter-investigation/`.
The compact `tps-stutter-summary.json` records the final sample alongside earlier
stages, including sample windows and remaining frame gaps.

## Verification and limits

- `npm run test:gameplay-preparation`: hidden nested pools, batching, cancellation,
  restoration after failures, final bounce injection while inactive, stable Fog,
  and no first-frame pipeline recreation, on WebGL and WebGPU.
- `node scripts/test-tps-render-preparation-browser.mjs`: pixel assertions for
  independent dissolve/blink state and material colors; zero new pipelines when
  character colors change, on both backends.
- `npm run test:player-hit-browser`: production R3F models, hit isolation,
  expiration, death priority and GPU rendering, on both backends.
- `npm run test:session-isolation`, production build, and changed-file ESLint pass.

Actual gameplay captures retain an existing startup Canvas event-connection
exception (`null.addEventListener`) observed before gameplay in the baseline and
subsequent runs. Therefore their whole-page `success` field is false; this is
not being presented as an error-free end-to-end audit. Weapon markers record
whether the player was alive; early captures in which the initial stall caused
death are unsuitable as weapon benchmarks. The short headless runs do not prove
that all intermittent stutters on the user's browser or during longer matches
are eliminated.
