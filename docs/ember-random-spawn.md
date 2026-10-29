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
