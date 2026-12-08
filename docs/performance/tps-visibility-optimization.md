# TPS visual culling changes — 2026-11-01

Implemented after the initial `tps-culling-multiplayer-findings.md` investigation.
The changes affect visual work; enemy interpolation, physics and server-owned
item state continue to run.

## Changes

- Drop items (including XP cubes and grenade packs) now use padded camera
  frustum, 240-unit distance and conservative planet-core occlusion tests.
  Only visible instances are animated and uploaded. Each batch uses its actual
  visible count, and empty batches are hidden rather than submitting zero-scale
  placeholder instances. The three-unit margin includes bobbing and the largest
  elite cube. Main and rear views build their own compact instance lists.
- Identical authoritative item snapshots retain the array and item identities.
  Changed items, order, removals and active flags still reconcile normally.
  This preserves the visual cache and avoids unnecessary store notifications.
- Enemies join the existing avatar visibility registry. Distant eyes/hats use
  the existing 90/75-unit hysteresis; the body silhouette remains visible.
  Offscreen/planet-occluded models stop visual animation and hit-reaction
  updates. Their colliders and snapshot processing remain active. Rear-camera
  visibility uses the same temporary scope as remote players.
- In TPS with WebGPU CSM, vegetation shadow proxies are restricted to the first
  two cascades. Character shadows retain all cascades; other planets retain the
  previous masks. Thus the most distant vegetation shadows are reduced on
  presets with more than two cascades. Nearby vegetation still casts shadows.
- All five drop material variants explicitly participate in gameplay GPU
  preparation even if there are no visible drops. Preparation restores counts
  and visibility before yielding, including when compilation fails.

## Measurements

Actual production components were mounted in isolated Chrome WebGPU fixtures
at 960×640 with high settings, matching the initial audit. CPU times include
the fixture's empty-scene rendering and normal callbacks; they are not isolated
feature costs. Draw values are renderer object submissions per frame.

| Condition | Before | After |
| --- | ---: | ---: |
| 24 distant enemies: submissions | 120 | 24 |
| 24 distant enemies: CPU/frame | 1.175 ms | 0.570 ms |
| 24 nearby enemies: submissions | 120 | 120 |
| 256 distant drops: item submissions | 5 | 0 |
| 256 distant drops: matrix writes/frame | 512 | 0 |
| 256 distant drops: CPU/frame | 0.304 ms | 0.151 ms |
| 256 nearby XP drops: item submissions | 5 | 2 |
| Empty drop batch instance counts | 256/256/32/32/32 | 0/0/0/0/0 |
| Vegetation shadow submissions at both audited views | 39 | 28 |

The warmed map follow-up baseline CPU samples were 3.830/3.605/3.606 ms before
and 3.472/2.870/2.937 ms after. Baseline drift remains; use the deterministic
submission reduction as the stronger evidence. Synthetic unchanged item
snapshots at 20 Hz preserved identity and caused zero color rewrites after
warmup (previously 37,888 rewrites across the measured run). Those items were
distant, so both visibility filtering and identity reuse contribute.

These results do not establish the user's new TPS FPS or GPU time. Full
gameplay also includes postprocessing, clouds, active skills, networking and
the rear render pass. Savings overlap and must not be added together.

## Validation and reproduction

- `npx tsx src/scripts/_test-tps-visibility.ts`: frustum/distance/horizon tests,
  scoped view restoration, no-shadow enemy culling, cascade masks and item
  snapshot reconciliation.
- `npm run test:remote-culling`: player, shadow, terrain and rear-view regressions.
- `npm run test:combat`: snapshot and authoritative pickup contracts.
- `npm run test:gameplay-preparation`: preparation lifecycle and browser render checks.
- `npm run build`: TypeScript and production bundle.
- `node scripts/audit-tps-performance.mjs --after`
- `node scripts/audit-tps-multiplayer-effects.mjs --after`
- `node scripts/audit-tps-followup.mjs --after`

The effects browser fixture also checks a main-only XP cube and a rear-only
grenade using real production instance buffers. Counts and main matrix data
restore after successful and failed rear operations; authoritative items stay
unchanged. All five material preparation counts restore after success/failure.

Raw results are in `tps-map-multiplayer-audit-after.json`,
`tps-multiplayer-effects-audit-after.json` and `tps-followup-audit-after.json`.
Original reports are retained for comparison. Slime-fragment rendering was
measured again as a control and is unchanged by this patch.
