# TPS WebGPU shadow cadence correction

Historical measurements below precede the moving-player self-shadow correction.
The nearest cascade now updates every frame; see
`moving-player-self-shadow-fix.md` for the current behavior and verification.

The live CPU capture showed approximately 2.78ms/frame in shadow submissions.
The hidden-planet fix removed unrelated resident work but did not address this
larger cost.

`SharedShadowMapMode` already requested an update every two frames, using the
renderer-wide shadow flags. `CSMProvider` independently set every cascade's
`needsUpdate` flag on every frame. WebGPU uses the per-light flags, so the
intended cadence was bypassed and all three cascades rendered continuously.

The provider now consumes renderer update requests and propagates the resulting
decision to both the cascade maps and `GraphicsCSMShadowNode.updateBefore`.
On skipped frames the cascade lights and their cameras retain the transforms
used to capture the reused maps. Automatic shadow rendering remains continuous
where enabled. Camera switches, projection/FOV changes, movement over two units
and turns over five degrees force a refresh. Resuming shadows also refreshes.
Shadow resolution, range, cascade count and normal caster detail are unchanged;
normal gameplay shadows refresh once per two display frames as originally
intended, with immediate refreshes for the discontinuities above.

## Controlled measurements

An offline production TPS scene was entered normally with postprocessing,
local player, terrain, vegetation and rear view. A fixed camera was used for
each A/B/A sequence. Transport and 19-bot combat were excluded, so these CPU
numbers are not a measurement of the user's FPS.

| Condition in the same run | CPU/frame | Shadow CPU/frame | Shadow submissions/frame |
| --- | ---: | ---: | ---: |
| Corrected cadence, A1 | 4.646ms | 1.002ms | 21.53 |
| Forced old every-frame updates, B | 5.193ms | 1.872ms | 43.00 |
| Corrected cadence, A2 | 4.071ms | 1.024ms | 21.47 |

All corrected baseline repeats rendered shadows on approximately 50% of
frames; the old mode rendered them on 100%. Shadow CPU averaged 1.00–1.09ms
across corrected repeats. Whole-frame drift is visible; the cadence and shadow
submission reduction are stronger evidence than an exact FPS prediction.

The same run also compared fully frozen shadow updates, rear view disabled,
and main geometry submission suppressed. These temporary test ablations were
restored after each measurement and never touched the user's session/settings.
They support main rendering/CSM as the larger costs in this fixture.

## Verification and limits

- TypeScript/production build, shadow scheduling tests, layer/culling tests,
  and rear-view unit tests passed.
- An actual WebGPU three-cascade fixture produced `[28, 0, 28, 0]` shadow
  submissions for render/skip/render/skip requests. Cascade camera/light
  transforms were unchanged on skipped frames; teleporting forced fresh maps.
- Full-scene A/B reports retain the pre-existing startup errors involving
  destroyed `ShadowMap`/`ShadowDepthTexture` resources. This separate lifecycle
  issue remains unresolved; the full-scene runner still reports failure for
  those console errors, rather than treating them as a clean pass.
- Actual 20-person gameplay FPS after this change has not been captured. The
  user's public TPS room was repopulated with 19 randomly distributed shooting
  bots after the previous 30-minute load run expired.

Raw data: `tps-render-ab-before.json`, `tps-render-ab-after.json`, and
`shadow-cadence-verification.json`.

Reproduce from frontend:

```powershell
npx tsx src/scripts/_test-shadow-update-schedule.ts
node scripts/audit-tps-followup.mjs --shadow-cadence
node scripts/test-planet-reentry-browser.mjs --cycles 1 --measure
```
