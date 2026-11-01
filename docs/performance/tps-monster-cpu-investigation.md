# TPS monster CPU investigation and model submission reduction

## New live capture

The second user-provided capture (`runtime-cpu-1793525240320.json`) covers
5,035 frames over 59.99 seconds with the same high preset, viewport and DPR as
the previous capture.

| Metric | Previous | New |
| --- | ---: | ---: |
| Average FPS | 79.93 | 83.92 |
| Average synchronous frame CPU | 10.815ms | 10.347ms |
| CPU P95 | 16.00ms | 16.90ms |
| Frames updating CSM | 100% | 51.68% |
| Shadow CPU/frame | 2.777ms | 1.794ms |
| Hidden snow LOD CPU/frame | 0.263ms | 0 |
| Main-view submissions/frame | 93.55 | 132.73 |
| Main-view CPU excluding shadows | 3.133ms | 3.988ms |
| Celestial submissions/frame | approximately 0 | 18.05 |

The fixes were applied, but approximately 0.98ms saved in shadows was largely
offset by 0.86ms more main-view CPU. The content/workload differs between
captures; this is not a controlled regression test. The latest capture still
has considerable frame-time variance. The old `Network apply` scope covered
peer/snowball work, not the enemy snapshot/death system; a dedicated enemy
scope and model-count counter were added rather than assuming its cost was
already excluded.

## Controlled workload separation

The real offline TPS scene, EnemySpawner, models and colliders were used with
20Hz synthetic snapshots. Churn replaced one enemy eight times/sec while
keeping 24 live enemies. FX-only queued 60 hit bursts/sec. Chrome sampling
included React/native work outside R3F frame callbacks.

Representative old-model measurements:

| Scenario | Average frame CPU | Main-view CPU | Physics CPU |
| --- | ---: | ---: | ---: |
| No enemies | 5.462ms | 2.335ms | 0.184ms |
| 24 nearby, stable | 9.156ms | 4.771ms | 0.290ms |
| 24 hidden, callbacks/colliders retained | 6.760ms | 2.860ms | 0.268ms |
| 24 with 8 replacements/sec | 9.845ms | 5.175ms | 0.330ms |
| FX only, 60 hits/sec | 6.848ms | 2.719ms | 0.199ms |
| 24 with churn and FX | 10.783ms | 5.350ms | 0.313ms |
| No enemies, repeated | 6.446ms | 2.722ms | 0.198ms |

These tests establish a substantial CPU cost from nearby monster presentation.
Reducing resolution, particle density or shadow quality does not reduce the
number of model meshes/material submissions. They do not establish server AI
as the cause: server AI and socket transport were intentionally excluded.
The later empty baseline drifted, so the exact differences above must not be
treated as stable FPS predictions.

Churn also triggered 40 full rear-view registry rebuilds in five seconds,
scanning approximately 56,840 object entries in total (about 30ms overall).
This is an additional CPU cost but not the dominant measured steady workload.
It remains a candidate if lifecycle spikes persist.

## Change

Enemies now share the existing rounded body geometry and a single merged
classic-eye geometry. The four eye/highlight meshes become one vertex-colored
mesh with per-vertex highlight emission. The body and face remain separate so
the existing face lag/hop animation is preserved. This reduces the default
enemy model from five submissions to two and avoids rebuilding its five
geometries on every spawn. Player customization paths remain the default
model path. Enemy preparation uses the same new face shader variant.

Body color and hit reactions remain per enemy; ranged/elite/boss scaling and
core effects use their existing renderer. Snapshot processing, kinematic
interpolation, colliders, health labels, hit geometry and culling remain active.

## Verification and repeatable A/B

With the same 24 real EnemyRenderer instances and unchanged collider handles,
an isolated WebGPU old/new/old/new/old sequence measured:

| Model | CPU/frame | Model submissions/frame |
| --- | ---: | ---: |
| Old A1 | 1.104ms | 120 |
| New B1 | 0.666ms | 48 |
| Old A2 | 0.988ms | 120 |
| New B2 | 0.639ms | 48 |
| Old A3 | 1.088ms | 120 |

An actual render-target pixel comparison with animation frozen found **zero
channel difference** over 28,138 foreground pixels. A repeated old-model
control was also identical. The real 5-to-2 draw reduction was asserted.
Before/after PNGs are `enemy-visual-before.png` and `enemy-visual-after.png`.

The full-scene new-model run also exercised stable, hidden, churn and FX
conditions successfully. Its empty baseline was 4.499–4.608ms, stable 24
enemies 5.301–5.359ms and churn+FX 6.495ms. That run froze time of day, while
the exploratory old-model run did not; it therefore **must not** be used as a
direct whole-game before/after FPS claim. The alternating isolated test above
is the controlled evidence for the model optimization.

Build, geometry/color/emission tests, model-culling tests, appearance tests,
rear-view unit tests and changed-file ESLint passed. The full TPS runner still
fails its final clean-console assertion because of the previously reproduced
startup ShadowMap/ShadowDepthTexture lifetime errors; these were not ignored
or claimed fixed. Isolated model and pixel checks passed without those errors.

Raw results: `tps-monster-audit-before.json`, `tps-monster-audit-after.json`,
`enemy-model-ab.json`, `enemy-visual-verification.json` and
`runtime-cpu-1793525240320-summary.json`.

Reproduce from frontend:

```powershell
node scripts/test-planet-reentry-browser.mjs --cycles 1 --monsters
node scripts/audit-tps-followup.mjs --enemy-model-ab
node scripts/audit-tps-followup.mjs --enemy-visual
npx tsx src/scripts/_test-enemy-visual-geometry.ts
```

Actual user-session FPS after this model change has not been captured.
