# TPS culling and multiplayer audit — 2026-11-01

The initial investigation changed only isolated measurement fixtures and reports.
Subsequent production changes and verification are recorded in
`tps-visibility-optimization.md`. Measurements below are main-thread
CPU times in separate 960×640, high-settings WebGPU fixtures, not the user's
80–100 FPS or a measured whole-frame GPU budget.

## Map culling coverage

The audit mounted the actual `EmberPlanetWorldRenderer`, including terrain,
water, vegetation, grass, structures, training dummies and CSM. Its camera
enabled the same water, vegetation and water-depth-excluded layers as
`BasicCameraRenderer`. Main objects and shadow proxies were checked against ECS
`Cullable` registrations; `frustumCulled=false` alone was not treated as failure.

| Category | Observed coverage |
| --- | --- |
| Terrain | All 60 chunk meshes registered with custom culling |
| Water | All 60 chunk meshes registered with custom culling |
| Trees/bushes/rocks | All 34 main/shadow meshes registered; separate shadow proxies |
| Grass | Registered; 453 of 23,832 instances retained at the session-anchor direction |
| Arena structures | 3 meshes outside custom culling root; ordinary Three frustum culling enabled |
| Training dummies | 3 meshes outside custom culling root; ordinary frustum culling enabled |

The structures/dummies lack the planet horizon culling path, but they are not
always drawn: in the session-anchor camera direction they produced zero main
or shadow submissions. In the north arena each group produced three main and
nine shadow submissions. Their small count makes them lower priority.

At both inspected views, vegetation produced 17 main submissions and 39 shadow
submissions. A warmed A/B/A follow-up at the session-anchor direction measured:

| Condition | CPU/frame |
| --- | ---: |
| Baseline A1 | 3.830 ms |
| Vegetation draw submissions suppressed | 2.515 ms |
| Baseline A2 | 3.605 ms |
| Shadow caster submissions suppressed | 2.785 ms |
| Baseline A3 | 3.606 ms |

The follow-up supports roughly 1.1 ms of vegetation submission cost and 0.8 ms
of caster submission cost under that fixture. They overlap and must not be
added. Culling itself averaged around 0.01 ms/frame. Grass/water removals did
not show a stable main-thread improvement above run-to-run drift; this does not
exclude their GPU shading cost. The original map run showed baseline drift,
which is why repeated warmed baselines were added.

## Enemy models

Production `EnemyRenderer` instances, Rapier kinematic bodies and procedural
models were measured with static server snapshots. Visible fixture cases were
required to submit actual enemy draws. Enemy bodies already have shadows
disabled, and the renderer has animation update LOD. It does not have the
remote-avatar distance detail/horizon-culling path.

| Condition | CPU/frame | Enemy draws/frame |
| --- | ---: | ---: |
| No enemies | 0.159 ms | 0 |
| 8 near enemies | 0.643 ms | 40 |
| 24 near enemies | 1.305 ms | 120 |
| 24 far enemies, in view | 1.175 ms | 120 |
| 24 behind camera | 0.422 ms | 0 |
| 24 far enemies, visual group hidden; bodies/updates retained | 0.335 ms | 0 |

Ordinary mesh frustum culling works behind the camera. Distance only reduces
animation frequency; far enemies still submit eyes and body separately.
Distance detail reduction is a stronger candidate than disabling colliders.
These static fixtures exclude damage UI and spawn/death resource churn.

## XP drops and supply drops

Enemy XP drops use `DropItemInstances`, unlike the fixed `ItemField` slots.
`ItemField` has planet-horizon rejection; `DropItemInstances` only filters the
item's `active` flag. It has no distance, frustum or horizon filtering.

The drop batches retain counts `[256,256,32,32,32]` and disable native frustum
culling. Empty/expired slots have zero-scale matrices, but the five batches
remain submitted, including when there are no items. Capacity is 608 instance
slots across the five batches, not 608 active items.

| Drop fixture | CPU/frame | Drop draw calls |
| --- | ---: | ---: |
| Component absent | 0.207 ms | 0 |
| Mounted, empty | 0.277 ms (repeat 0.217 ms) | 5 |
| 64 far XP drops | 0.238 ms | 5 |
| 256 near XP drops | 0.307 ms | 5 |
| 256 far XP drops | 0.304 ms | 5 |
| 256 behind camera | 0.295 ms | 5 |
| 256 hidden by parent group | 0.214 ms | 0 |

For 256 XP drops, 512 instance matrices are rewritten per frame regardless of
distance/view. The additional desktop CPU cost in this fixture is around
0.1 ms, so drop culling alone is not evidence for a large FPS recovery.
GPU cost and lower-end devices remain separate concerns.

`processItemServerStateSystem` also reconstructs every item object on each
snapshot. Consequently, the drop renderer's WeakMap identity cache and array
identity check cannot survive an otherwise unchanged received snapshot.
A stress test with 256 unchanged items at 20 Hz measured 37,888 color writes
versus approximately 512–1,120 without repeated snapshots, and CPU/frame around
0.423 ms versus 0.386–0.398 ms. This is an upper-bound stream: the real server
sends item snapshots when dirty, not necessarily every tick. Avoiding unchanged
object reconstruction is a sound allocation/buffer improvement, but this test
does not identify it as the dominant current bottleneck.

## Global hit effects and other candidates

Every accepted enemy hit queues slime fragments while the client is in TPS,
regardless of its distance, camera view or planet-side visibility. Typical
bursts request 64 particles, pistol bursts 96, deaths 180. The implementation
already uses stable pooled systems (1536 particles × 2), queue limits, and a
12-burst/frame cap; it does not create a new mesh per hit.

An isolated synthetic ~60 hits/sec test requested 14,928 particles per scenario,
including warm-up. Near/far CPU was about 0.299/0.294 ms; filtering far events
reduced it to 0.229 ms. Compute submission CPU was approximately 0.059 ms/frame
while active. Filtering is still appropriate for invisible bursts, but this
main-thread result is small; GPU simulation cost was not separately established.

Code-level candidates, not separately workload-profiled here:

- Enemy projectiles, weak-point markers, shields, drones and skill-effect
  instance batches disable native frustum culling and rebuild active instance
  data without the avatar visibility policy. Their cost depends on active
  effects; empty systems must not be assumed to explain current FPS.
- XP pickup proximity processing iterates active session items, independent of
  visual culling. Correct pickup/gameplay queries must be preserved or narrowed
  spatially if their own measured cost becomes significant.
- Enemy pose/state snapshots are already indexed and normal position updates
  avoid rebuilding React enemy lists. Frequent real spawn/death events still
  mount/unmount models and drops; that churn was not represented by the static
  enemy fixture.
- Clouds, post-processing, the rear-view pass, real transport/JSON handling and
  the user's viewport/GPU cost were excluded. The measured CPU components do
  not fully attribute the user's 80–100 FPS. Cloud shells intentionally cover
  the view and are not ordinary distance-culling candidates.

## Recommended order

1. Add conservative per-view/horizon and distance-detail treatment to enemy
   visuals, preserving all authoritative state, pose data and relevant colliders.
2. Tune vegetation shadow distance/LOD/cascade participation, keeping existing
   main and shadow culling paths. Do not disable culling on already-managed batches.
3. Cull XP/drop instances per main/rear view and set batch counts to the number
   actually submitted, while retaining authoritative items and pickup logic.
   Preserve object identities for unchanged item snapshots.
4. Reject clearly invisible global hit effects before particle emission; then
   measure real spawn/death, rear-view and GPU/post-processing costs if further
   headroom is required.

## Artifacts and reproduction

- [Map and enemy audit](tps-map-multiplayer-audit.json): 16 map cases, 7 enemy cases.
- [Drop and particle audit](tps-multiplayer-effects-audit.json): 9 drop cases, 6 particle cases.
- [Repeated map and snapshot audit](tps-followup-audit.json): 5 map cases, 3 snapshot cases.

From `frontend`, with a local browser/GPU available:

```powershell
node scripts/audit-tps-performance.mjs
node scripts/audit-tps-multiplayer-effects.mjs
node scripts/audit-tps-followup.mjs
```

Each script creates its own Vite/browser fixture and closes it afterward. No
game account, session membership, backend state or production code is changed.
TypeScript compilation and `git diff --check` passed. Early exploratory runs
with incomplete camera layers were discarded; retained enemy cases assert that
visible enemy geometry actually draws.
