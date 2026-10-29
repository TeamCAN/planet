# Ember random spawn

## Diagnosis

- Base: latest fetched `origin/dev`, `dbb1e39b` (2026-10-29).
- Branch: `feature/ember-random-spawn/donghyeok`; no separate worktree.
- `planEmberSpawn` delegates to `planRestrictedSpawn` with network spawning enabled.
  That path first chooses an existing player and searches within a 90-unit radius.
  It only searches globally after local candidates fail, so valid land near a peer
  keeps both new arrivals and respawns clustered around existing players.
- Planet selection and both Ember scene planners use `planEmberSpawn`, so the
  policy belongs there rather than in the shared Snow/network spawn helpers.

## Checkpoints

1. Record the cause and intended policy (this document).
2. Add a deterministic regression: the same random sequence must produce the
   same Ember plan with or without network peers. Check land clearance, placement,
   varied samples, and fallback after repeated water samples.
3. Make Ember use global random land selection for entry and respawn. Preserve
   water clearance, terrain placement, bounded retries, and deterministic fallback.
   Run the regression, existing network/Snow spawn checks, TypeScript and lint.

## Scope

Ember player entry and respawn only. Other planets retain their current policy.
Random selection does not guarantee a minimum distance from another player.
No push is performed.

## Terrain clearance follow-up

The analytic Ember elevation is sampled at mesh vertices when building terrain.
Between vertices, the rendered and Rapier surfaces are planar triangles rather
than the analytic function. Spawn planning previously used the analytic height
plus a fixed radial offset, which does not verify clearance from these triangles
or account for steep slopes. A kinematic controller starting inside the surface
cannot rely on normal falling collision detection to recover.

Follow-up checkpoints: add an actual Rapier terrain overlap regression, then
resolve Ember placement against the same triangle geometry and reject slopes
too steep for standing. Preserve global randomness and water clearance.

The new planner samples the shared surface index for the exact Ember triangle
position and outward face normal. It rejects slopes above the character's
configured 50-degree climb limit and divides radial clearance by the normal/up
dot product, preserving clearance measured perpendicular to the triangle.

The old planner failed the actual-terrain clearance regression at seed
`ember-clearance-7`. The updated planner passes all 1,024 seeds. The bounding
sphere encloses the standing capsule regardless of initial orientation; the
test also covers neighboring triangles through Rapier's shape intersection.

## Validation

- Before the fix, the regression failed at peer independence: the same seed
  selected a point near the peer instead of the solo global point.
- `npm.cmd run test:ember-spawn`: passed (64 seeds, network and solo plans,
  peer-independent results, water clearance, terrain offset, random variation,
  and fallback after 128 rejected random candidates).
- `npm.cmd run test:ember-spawn` now also runs the actual Rapier terrain
  clearance regression (1,024 seeds): passed after the clearance change.
- `npx.cmd tsx src/scripts/_test-network-spawn.ts`: passed; shared nearby
  spawning and queued snapshot handling retain their existing behavior.
- `npx.cmd tsx src/scripts/_test-snow-respawn.ts`: passed.
- `npx.cmd tsc -b`: passed.
- ESLint on `playerSpawn.ts` and both Ember regression scripts: passed.
- `git diff --check`: passed.
- No interactive gameplay session was run. Entry and repeated death/respawn
  in a populated Ember room remain the manual gameplay follow-up.
