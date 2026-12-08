# Ember respawn rock collision

- Branch: `fix/ember-respawn-rock-collision/donghyeok` (from `dev`, `182cd02e`).
- Commit format: `type: description`, matching repository history; no scope parentheses.
- Existing staged and unstaged changes are excluded. No push.

## Checkpoints

1. Trace death / respawn / collider streaming and record investigation.
2. Add a deterministic regression for the confirmed failure and apply a focused fix.
3. Run related collision and spawn checks, and record results and remaining limits.

## Investigation

Ember retains PlayerRenderer and its rigid body across respawns. Death disables the
body collider and sensor; spawn setup recreates the character controller after
nearby world colliders report ready. ObjectColliderStreaming switches from the
spawn anchor to the ECS character position once playerSpawnStatus is ready.
ObjectColliderStream loads within 140m and releases beyond 200m, with bounded
work per update. Rocks use standalone fixed convex colliders.

The investigation must distinguish disabled player colliders, missing streamed
rock colliders, and spawn overlap. A ready flag or a visible rock alone does not
prove that character movement is blocked. Verification must exercise Rapier
character movement before and after death / teleport / collider reload.

## Confirmed causes and fixes

The user narrowed the symptom to flat slabs: side approaches block movement,
but approaching the top with a jump can penetrate the rock. The smaller foot
probe can miss a slab edge while Rapier's full capsule is still supported.
Previously gravity continued accumulating in that state. In a rotated autumn
slab scenario, velocity reached -32.1 and the capsule penetrated at frame 132.
This is location/contact dependent; respawning can expose a different contact
configuration. A respawn-specific disabled-collider failure was not reproduced.

`Character.move` now clears downward velocity after Rapier reports support for
the current movement. The separate foot probe still controls jumping, including
the existing ascent lock and repeated landing jumps. No jump eligibility rule
was loosened.

Enemy movement had a separate omission: server terrain exports contain terrain
only, and `CombatStructures.move` knows the hand-authored structures only.
Procedural rocks were absent. Enemy rendering follows authoritative positions,
so client colliders alone cannot stop them. The browser export now mounts the
actual `EmberVegetation` collider registration path and exports all 240 convex
rock hulls, including their exact seeded placements, rotation and scale.
`CombatRocks` sweeps the existing conservative enemy body envelope against those
hulls and the structures, selecting the earliest hit and sliding along it.
Chase and knockback share that movement path. Normal and boss spawns reject
positions overlapping rocks.

## Checkpoint commits

| Commit | Checkpoint |
| --- | --- |
| `b2c28a2f` | Investigation and scope |
| `763600e6` | Slab landing and retained-player browser regression fixtures |
| `d9f47ac7` | Reset falling velocity on capsule support |
| `2685f161` | Export authoritative Ember rock hull data |
| `4145f7cc` | Server enemy rock collision and spawn exclusion |
| Final validation commit | Complete browser fixture registrations and record results |

## Validation

- The regression run against the pre-fix Character implementation fails on actual
  slab penetration at frame 132: scale 1, z 0, attempted jump x -4,
  radial up `(0.381000381, -0.889000889, 0.254000254)`. The speed assertion was
  removed for this baseline run to verify actual intersection, not only velocity.
- The fixed slab regression passes 6,480 frames and 36 successful jumps across
  two planet orientations, three scales, three lateral offsets and two approach
  timings. The wider exploratory sweep also passed 21,600 frames after the fix.
- WebGL and WebGPU browser fixtures each pass initial setup plus three
  death/pending/respawn cycles using the actual PlayerRenderer. The rigid body
  stays the same, the capsule is enabled, one controller remains, and a fixed
  rock proxy stops downward movement at y `518.0101000070572` in every life.
  See `docs/performance/retained-player-collision.json`.
- Object collider streaming, TPS static queries, jump support and TPS movement
  reset tests pass.
- Dedicated server tests pass: 205 tests in 25 suites, including rock sweeps,
  elite body clearance, wall sliding, fast knockback, overlap escape and loading
  the real exported hull resource.
- Re-exporting all 240 rock hulls produces the identical compressed resource
  SHA256, confirming deterministic asset generation.
- Targeted ESLint and `tsc -b --pretty false` pass for the final source state.

The browser test is an isolated fixture, not an online gameplay recording.
Live visual confirmation at the user's offending slab and a restarted server
remains a manual check. Server obstacle avoidance uses collision sliding; this
change does not add pathfinding around arbitrary rock formations.

## Commands and maintenance

From `frontend`:

```text
npx.cmd tsx src/scripts/_test-rock-landing.ts
npx.cmd tsx src/scripts/_test-jump-support.ts
npx.cmd tsx src/scripts/_test-object-collider-stream.ts
npx.cmd tsx src/scripts/_test-tps-object-streaming.ts
npx.cmd tsx src/scripts/_test-tps-movement-reset.ts
node scripts/test-tps-render-preparation-browser.mjs --respawn-collision
node scripts/test-tps-render-preparation-browser.mjs --export-ember-rocks
npx.cmd tsc -b --pretty false
```

Regenerate `backend/src/main/resources/ember-combat-rocks.json.gz` whenever Ember
vegetation placement settings or rock geometry/transforms change. The exporter
uses an isolated local browser fixture and does not connect to a gameplay server.

From `backend`:

```text
.\gradlew.bat test --tests 'com.example.planet_server.dedicated.*'
```

Existing unrelated staged/unstaged work is preserved. No push was performed.

## Follow-up: player mesh sinks while the capsule remains supported

The user reported that the original change did not fix the visible issue and
provided a screenshot of the red body embedded in a flat slab. The previous
physics regression did not exercise per-frame visual animation, so its passing
result was insufficient to establish that the displayed character stayed above
the rock.

`useProceduralPlayerAnimation` was sampling `GROUND_RAY_FILTER`, which excludes
`OBSTACLE`. On a slab, the capsule can stand on the rock while the animation
places the body on the lower terrain beneath it. This is separate from the
previously reproduced falling-speed accumulation.
Low slabs leave that lower terrain within the animation's five-unit search
distance; taller rocks can cause the ray to miss and use the safe capsule-bottom
fallback instead. This explains why the visible symptom depends on rock shape.

The animation now samples both ground and obstacle groups. It also clamps the
smoothed local support point to the capsule's bottom, so a cached lower terrain
sample cannot pull the body into the slab during a landing transition.

The new `--rock-visual` browser fixture runs the actual ProceduralPlayerModel and
measures its body mesh bounds on every animation frame. Terrain is at y 500,
the slab top at y 501, and the supported capsule origin at y 502.01. Against the
pre-fix animation, this fails with body bottom y `499.9998910937339`, reproducing
the screenshot's visual sinking despite a supported capsule. With the fix,
WebGL and WebGPU keep the body bottom above y `501.0099` during landing,
airborne animation and a respawn reset. Returning to terrain is also checked to
avoid leaving the model hovering on a stale rock sample.

```text
node scripts/test-tps-render-preparation-browser.mjs --rock-visual
```

Results are recorded in `docs/performance/player-rock-visual.json`. This is an
isolated actual-model animation fixture; the user's deployed session has not
been directly inspected. Existing unrelated model/graphics edits remain outside
these commits, and no push is performed.

Follow-up checkpoints: `87b307ac` adds the failing visual regression;
`c27600a6` fixes support-surface sampling and landing interpolation. The final
actual-model browser run passes on WebGL and WebGPU, along with the existing
6,480-frame slab movement test and jump-support test. Targeted ESLint and
`tsc -b --pretty false` also pass after the final changes.

## Cloudflare deployment failure investigation

The supplied Cloudflare notification reports a failed deployment of
`95f62bb61a3b736b1ec6ed214170d1fdeae55aa8` (deployment
`de25ff03-e577-4baa-86e1-d1abfb7ceac1`). The user cannot access the deployment
logs, and the connected GitHub account cannot read this repository's check
details. No Cloudflare error message or failing stage has been obtained.

Local verification on 2026-10-28:

- `git ls-remote` confirms the remote fix branch points to `95f62bb6`.
- The existing workspace passes the full `npm.cmd run build` command.
- A separate detached checkout of exactly `95f62bb6`, excluding all uncommitted
  work, passes `npm.cmd ci --no-audit --no-fund` followed by
  `npm.cmd run build`, including TypeScript and Vite production bundling.
- Verification uses Node `v22.23.1`, npm `10.9.8`, and the committed lockfile.
- No import filename case mismatches were found in the checked source/build
  paths. The clean build emits 156 files; its largest file is 5,575,896 bytes.

These results do not establish why Cloudflare failed. Deployment settings,
environment/toolchain differences and service failures remain unverified.
No application or deployment configuration is changed on speculation, and no
push or deployment retry is performed. A project account with access to build
logs or a new deployment attempt's error output is needed to identify the
Cloudflare-specific failure.
