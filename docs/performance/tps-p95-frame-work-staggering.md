# TPS frame-time tail: shadow/rear work overlap

The measurements below precede the moving-player self-shadow correction.
The nearest cascade now updates every frame, and staggering uses full-CSM
refreshes as its busy marker. See `moving-player-self-shadow-fix.md`.

## Live capture evidence

`runtime-cpu-1793527163484.json` contains 6,660 frames over approximately
60 seconds: average 111.01 FPS, synchronous CPU average 7.882ms, P95 12.700ms,
P99 15.800ms, maximum 40.000ms. P95/average is 1.61.

Grouping actual frames by render work shows a periodic cause for the tail:

| Shadow update | Rear scene update | Frames | Average frame CPU |
| --- | --- | ---: | ---: |
| No | No | 2,694 (40.45%) | 5.571ms |
| No | Yes | 434 (6.52%) | 9.454ms |
| Yes | No | 2,864 (43.00%) | 8.704ms |
| Yes | Yes | 668 (10.03%) | 12.658ms |

Shadow update frames cost approximately 2.89–2.99ms in the shadow pass itself.
Rear-update frames cost approximately 3.81ms in the rear system. Previously
these periodic tasks were independently scheduled, so their costs accumulated
on about one frame in ten. This supports spreading work to reduce the ordinary
P95 tail without expecting a large reduction in average work.

The capture also has rarer outliers: two rear renders around 29ms and one main
render around 31ms. Their underlying causes cannot be determined from these
scopes alone, and this change does not claim to eliminate them.

## Change

- CSM publishes whether shadow work is scheduled for the current R3F frame.
  The marker is scoped to the renderer and exact frame clock value.
- When rear rendering is due on a shadow frame, it can reuse its cached image
  for one additional display frame. Cached-image composition and aim/hit HUD
  presentation still run every display frame.
- Rear world rendering and its temporary culling/camera mutations execute on
  the next available frame. If shadow work continues, the next attempt renders
  anyway. Already late work is not deferred further.
- The deadline advances from the previous 50ms deadline, not from a deferred
  completion time. Short deferrals therefore do not accumulate into a lower
  refresh rate. First images and resumed/invalidated views render immediately.
- Rear registry rebuilds now have a separate diagnostic scope/counter to help
  distinguish future lifecycle spikes from GPU/render-submit stalls.

The deliberate tradeoff is up to one additional frame of rear-image latency
when heavy passes would overlap. Resolution, map quality, main-camera updates
and gameplay simulation are unchanged.

## Repeated full-scene A/B/A/B/A

An offline production TPS scene with 24 real enemy models/colliders, gentle
camera motion and frozen time of day was rendered at 1434×778 with DPR 1.25.
The same running pass was used; only the scheduling override was toggled.

| Scheduling | CPU average | CPU P95 | CPU P99 | Overlap | Rear updates |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original A1 | 5.355ms | 8.60ms | 10.30ms | 7.88% | 20.01Hz |
| Spread B1 | 5.118ms | 7.40ms | 8.20ms | 0% | 20.02Hz |
| Original A2 | 5.180ms | 8.10ms | 10.00ms | 7.08% | 20.00Hz |
| Spread B2 | 5.370ms | 7.70ms | 9.20ms | 0% | 20.00Hz |
| Original A3 | 5.908ms | 9.60ms | 12.40ms | 7.83% | 20.01Hz |

The overlap reduction and retained update rate are deterministic evidence.
Timing drift and the shared GPU limit exact predictions. The test excludes bot
transport/combat, and the user's post-change P95 has not been captured.

The full-scene runner retains its failing clean-console assertion for the
pre-existing startup `ShadowDepthTexture` lifetime errors. Timing samples were
collected, but the full run is not described as a clean validation pass.

## Checks

- TypeScript/production build and changed-file ESLint passed.
- Unit schedule simulation retains 20 updates in one second while moving
  periodic overlap from 10 frames to the initial fresh-image frame only.
- First image, resume, continuous-busy bounded retry, late-frame catch-up,
  renderer/frame isolation and cached composition tests passed.
- Rear-view, avatar/terrain culling and gameplay-preparation regressions passed.
- Actual WebGL and WebGPU rear rendering/preparation, image orientation,
  main-view preservation, compositing, aim/hit behavior and 20Hz cache tests passed.

Raw results: `runtime-cpu-1793527163484-summary.json` and
`tps-rear-shadow-p95-ab.json`.

From frontend:

```powershell
npx tsx src/scripts/_test-rear-view-schedule.ts
npm run test:rear-view
npm run test:gameplay-preparation
node scripts/test-planet-reentry-browser.mjs --cycles 1 --p95
```
