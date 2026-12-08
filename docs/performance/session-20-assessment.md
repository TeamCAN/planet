# 20-player session measurements — 2026-11-01

The measured client cost is predominantly rendering work. Reducing remote pose
updates or removing their physics bodies is a lower priority in these fixtures.
The local server's internal combat processing has substantial headroom at 20
players; transport and production deployment capacity still require separate checks.

## Method and scope

- The earlier live test connected 19 separate Firebase anonymous identities to
  the human player's 20-seat local session, with real Socket.IO traffic. It ended
  after its configured 30 minutes and reported no cleanup errors.
- Controlled client tests used a separate anonymous guest, its own local session,
  headless Chrome 156, WebGPU, a 960×640 viewport, and the development build.
- Synthetic peers entered the actual network event drainer at 20 Hz, using the
  production remote models, interpolation, labels, and Rapier bodies. They did
  not create 19 additional sockets or exercise JSON decoding, weapons, snowballs,
  or terrain-aware bot movement. These are client isolation tests, not complete
  20-player gameplay benchmarks.
- Each sample lasted eight seconds after 5.5 seconds of stabilization. The
  camera was held fixed before rendering. Each scenario verified its fixture
  body count. Initial and final baselines were repeated.
- The user's browser shared the GPU. Absolute FPS is not a device/production
  guarantee. The approximately 180 FPS ceiling can conceal small increases in
  CPU time. Moving-crowd results varied, so report their range rather than a
  single precise improvement percentage.
- GPU query scopes were not validated as whole-frame GPU time. Attribution below
  uses CPU scopes and controlled rendering changes, not a claim that GPU cost
  has been excluded.

## Client results

Frame times are average milliseconds; the FPS column is `1000 / meanMs` rounded.
Population includes the local player.

| Condition | Frame time | Approx. FPS |
| --- | ---: | ---: |
| 1 player, initial/final baseline | 5.55–5.56 | 180 |
| 8 players, moving remotes | 5.73 | 175 |
| 12 players, moving remotes | 6.75 | 148 |
| 20 players, moving remotes, two samples | 7.78–9.78 | 102–129 |
| 20 players, remote models/labels hidden; physics retained | 5.63 | 178 |
| Same hidden case, remote bodies disabled | 5.61 | 178 |
| 20 players, remotes stationary | 7.09 | 141 |
| 20 players, remotes at approximately 141–150 m | 8.01 | 125 |
| 20 players, remotes at approximately 296–305 m | 7.31 | 137 |
| 20 players, camera turned away, zero fixture bodies in frustum | 5.67 | 176 |

The far fixture uses tangent offsets of 150/350 m projected onto the spherical
surface; the table reports measured straight-line distances. All 19 distant
fixture bodies remained in the camera frustum. Turning away also changes the
world view, so that case is not a pure remote-character cost subtraction.

In the near moving case, per-frame CPU scopes averaged approximately:

| Scope | 19 remote peers |
| --- | ---: |
| Remote pose callbacks | 0.038 ms |
| All model animation callbacks, including local model | 0.055 ms |
| All model hit/blink callbacks, including local model | 0.010 ms |
| DOM labels projection | 0.055 ms |
| Applying queued network state; transport/JSON excluded | 0.007 ms |
| Rendering and post-processing, inclusive | 5.94 ms |

The initial solo rendering/post scope averaged about 3.53 ms. Main-view draws
rose from about 78 to 171 and shadow draws from 58 to 115. At long distance,
main-view draws remained approximately 173. Animation LOD is therefore not
removing most model drawing work in this setup.

## Shadow A/B validation

A second run held the 19 remote peers stationary and alternated the original
shadow flags with remote shadows disabled. Original per-mesh flags were preserved;
decorative meshes were not given additional shadows.

| Condition | Average frame time | Inclusive render/post CPU |
| --- | ---: | ---: |
| Shadows A1 | 7.26 ms | 5.83 ms |
| Remote shadows disabled B1 | 6.33 ms | 5.20 ms |
| Shadows A2 | 6.93 ms | 5.80 ms |
| Remote shadows disabled B2 | 6.32 ms | 5.20 ms |
| Remote visuals hidden | 5.56 ms | 3.97 ms |

Disabling remote shadows saved about 0.6 ms in the CPU render scope, and
approximately 0.6–0.9 ms in observed frame intervals. Shadow draws fell from
128 to 71. Shadow reduction helps, but does not remove the whole remote-player
render cost. Baseline in this run was 5.57 ms initially and 5.55 ms finally.

An exploratory run that incorrectly enabled shadows on decorative meshes was
discarded. Only corrected runs are represented by the retained reports.

## Internal server combat benchmark

The opt-in `CombatLoadTest.measureTwentyPlayerRooms` runs 20 players with 24
enemies per room, normal weapon fire and duplicate-candidate flooding, twice for
one and ten rooms. It invokes the real handlers/runtime and JSON serialization
with a mocked broadcast transport, using synthetic time. It does not measure
TCP fan-out, Firebase latency, real-time arrival contention, browser combat
effects, or all high-level/ranged enemy and skill combinations.

| Rooms × players | Normal flush p95 | Flood flush p95 |
| --- | ---: | ---: |
| 1 × 20 | 1.40–1.78 ms | 1.26–1.34 ms |
| 10 × 20 | 5.16–5.82 ms | 5.37–5.43 ms |

The ten-room figures are the aggregate time until all room tasks become idle.
All eight conditions had zero measured flushes over 34 ms and zero pending
damage/death events after flush. The live scheduler's configured interval is
50 ms. These results apply to this local machine and internal workload only.

## Next changes supported by the evidence

1. Reduce remote-model draw submissions: simplify distant eyes/accessories and
   use shared geometry/instancing or batching where appearance and hit states
   can be preserved. Distance-based animation throttling alone is insufficient.
2. Reduce distant shadow casters, or use a simpler shadow representation. Keep
   nearby character shadows where they matter visually.
3. Repeat the same measurements after each change, then test real snowballs,
   shooting, explosions, and skills in a production build at the target viewport.

No rendering optimization was applied as part of this measurement work.
The subsequent [remote avatar culling change](remote-avatar-culling.md) records
the implementation and its controlled before/after validation.

## Artifacts and rerunning

- [Client comparison](session-20-client-webgpu.json): 13 conditions.
- [Shadow A/B comparison](session-20-client-shadow-ab-webgpu.json): 7 conditions.
- [Server measurements](tps-server-combat-load-20-players.csv): 8 conditions.
- Detailed client captures remain in the ignored
  `frontend/node_modules/.cache/planet-session-measure/` directory; compact reports
  contain their paths and summary statistics.

From `frontend`, with the local server and Vite already running:

```powershell
npm run measure:session-client
npm run measure:session-client -- --focused
```

These commands create and clean up their own guest identity. The default API is
WebGPU; `--webgl` selects WebGL, which was not measured in this assessment.

From `backend`:

```powershell
.\gradlew.bat combatLoad --tests "*.CombatLoadTest.measureTwentyPlayerRooms"
```

TypeScript compilation and `DedicatedSessionRegistryTest` also passed.
