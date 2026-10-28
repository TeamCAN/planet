# PvP damage balance diagnosis

- Base: latest fetched `origin/dev`, `dbb1e39b`.
- Branch: `fix/pvp-damage-balance/donghyeok`.
- Request: halve overall damage between players; do not push.

## Cause and scope

`PvpBalance.DAMAGE_SCALE` is currently `1.0`. `PlayerProgression.pvpDamageTaken()` combines this scale with the victim's armor reduction, and `DedicatedRoomRuntime.damagePlayerByPlayer()` applies the result before shields and health.

Rifle/secondary hits, grenades, rocket blasts, laser, katana, wave, rocket jump, frenzy, damaging fields, and player bleed all use this common path. Enemy damage and environment damage use `damagePlayer()` directly and must remain unchanged. Grenade self-damage also shares the PvP path and will be halved consistently.

## Checkpoints

1. Record diagnosis and agreed scope.
2. Update combat regression expectations to half damage and confirm failure with the original scale. Retain enemy damage assertions.
3. Set the shared scale to `0.5`, run backend tests, and record validation.

Existing staged and unstaged graphics changes were preserved in stash `WIP before pvp damage balance 2026-10-28` on `fix/settings-escape-pointer-lock/donghyeok`.
