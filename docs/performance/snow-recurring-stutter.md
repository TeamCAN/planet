# Snow recurring stutter — 2026-10-31

This follow-up investigates interruptions during ordinary play after the
first-use/respawn fixes. It does not alter those fixes.

## Reproduction and evidence

The actual local Snow game ran eight movement/dash/strafe/idle cycles under Vite
development mode, WebGPU, headless Chrome, 960 × 640. A 500.1 ms frame interval
occurred roughly 77 seconds after world reveal. The corresponding browser task
lasted 498 ms. There was no new render pipeline or slow GPU submission/upload
in that interval, and the sampled GPU completion waits around it were short.

The CPU profile showed React's development prop formatter (`ct`/`Dl` in the
installed Fiber reconciler), native performance-record creation, and garbage
collection. Browser long-animation-frame attribution identified React scheduled
work and the R3F frame callback. CPU/profile clocks were synchronized through
CDP Performance metrics to align those samples with the rAF timeline.

A second run disabled V8 CPU sampling and measured native `performance.measure`
calls in the test browser. It reproduced 183.3/266.6 ms gameplay intervals.
The slow records belonged to **IcePlateResidency**, with 581307 and 876344
changed-prop entries. Creating the latter native record alone took 144.3 ms;
the containing browser task took 256 ms. Thus the issue also reproduced without
the CPU sampler running.

`IcePlateResidency` only consumes `sourceIndex` and `bounds`, but its caller
passed full `PlateChunk` objects containing geometry and typed collider buffers.
TypeScript's narrower interface did not remove those runtime fields. When the
streamed chunk array changed, React's development prop-diff logging traversed
and serialized the large arrays, allocating many temporary entries. This
explains why the problem recurred as the player moved rather than only on entry.

## Minimal application fix

`IcePlateRenderer.tsx` now memoizes an explicit projection to `{ sourceIndex,
bounds }` before passing chunks to `IcePlateResidency`. The original bounds
objects and IDs are retained. No rendering quality, geometry generation,
collision rules, residency thresholds or application profiling APIs changed.
The detailed performance hooks exist only in the browser test harness.

## Validation

Both comparison runs used six movement/dash/strafe/idle cycles without V8 CPU
sampling. Positions differ between fresh sessions, so these are diagnostic
comparisons rather than controlled identical-route benchmarks.

| Measured repeated-play window | Before | After |
| --- | ---: | ---: |
| Duration | 73.47 s | 73.41 s |
| Maximum rAF interval | 266.6 ms | 33.2 ms |
| Intervals ≥ 50 ms | 2 | 0 |
| Maximum residency record entries | 876344 | 84 |
| Maximum native residency record call | 144.3 ms | 0.1 ms |

The after capture contains 126 actual residency updates, confirming that the
changed path was exercised. Its recorder included small residency records too;
the before recorder retained only large/slow records, so record counts cannot
be compared directly. Automated checks of the after artifact require residency
activity, fewer than 1000 properties per residency record, and zero ≥50 ms
intervals in the measured repeated-play window.

Ice plate surface/side collision tests, existing eviction/support/pinning
checks, the TypeScript/Vite production build, changed-file ESLint and script
syntax validation passed. Early handoff delays were not targeted. The raw
captures retain the existing startup Canvas `null.addEventListener` exception,
so this is not an error-free whole-page audit. Longer interactive and multiplayer
play remain outside this short single-guest verification.

Compact evidence: `snow-recurring-stutter.json`. Raw captures and CPU profile:
`C:/Users/jino9/.codex/visualizations/2026/10/31/01a19019-120f-7863-89c2-630989eb7b2c/snow-stutter-investigation/`.

Reproduction from `frontend`, with `AUDIT_ORIGIN`, a unique `AUDIT_REPORT_TAG`,
and an external `AUDIT_ARTIFACT_DIRECTORY` set:

```text
AUDIT_SOAK_CYCLES=6 node scripts/test-tps-gameplay-browser.mjs --webgpu --stutter --snow --snow-soak --no-js-profiler
```

In PowerShell, set `AUDIT_SOAK_CYCLES` using `$env:AUDIT_SOAK_CYCLES='6'` before
running the Node command.
