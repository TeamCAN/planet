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
