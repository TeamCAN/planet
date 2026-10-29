# Ember multiplayer spawn browser validation

Date: 2026-10-29 (Asia/Seoul). Gameplay source: `c6b81e45`.
Branch: `feature/ember-random-spawn/donghyeok`.

## Setup

- Headless Chrome 156, WebGL2, low graphics, 640 x 360 viewport.
- Three independent anonymous identities in separate browser contexts, each
  with its own game tab. Real guest entry, automatic session matching, Ember
  selection, controller creation, gravity and network synchronization.
- Local Vite at `127.0.0.1:3011`, REST at `18080`, Socket.IO at `19092`.
- Isolated RTDB namespace: `dev/donghyeok-ember-spawn-audit`.
- Firestore balance persistence disabled. The successful run used default
  enemy spawning and a temporary 30-minute server spawn-protection duration.
- To run the audit backend, only `EMBER_SPAWN_PROTECTION_MS` was temporarily
  changed from `3_000` to `1_800_000`, compiled, and the source immediately
  restored. `bootRun -x compileJava` ran that audit bytecode. Afterwards the
  normal source was rebuilt by the backend regression test and the server
  was stopped. No production invulnerability change is included in the commits.
- Rear view remained enabled, as observed in screenshots. Its initial guest
  cache override did not change runtime settings; report metadata was corrected
  to record the observation.

## Results

Three players shared one actual session and each received both remote peers.
Four observations, separated by five-second waits, passed:

- All players alive, HP 100, server-granted spawn protection active.
- One local controller per tab, network connected and all peers present.
- Player centers stayed above the actual Ember triangle surface. At the final
  observation the radial gaps were 1.016, 1.176 and 1.016 world units.
- Maximum observer/peer position difference across all observations: 0.022
  world units (test tolerance: 2).
- No browser console errors or unhandled exceptions. Test guests disconnected
  and their anonymous Firebase accounts were deleted without cleanup warnings.

Final simultaneous coordinates, measured from the live rigid bodies:

| Player | X | Y | Z |
| --- | ---: | ---: | ---: |
| 1 | -54.007 | -99.680 | -488.868 |
| 2 | -333.614 | 378.575 | 26.742 |
| 3 | -361.765 | -337.761 | -84.775 |

The JSON report contains the full-precision measurements.

| Players | Straight distance | Reference surface arc |
| --- | ---: | ---: |
| 1–2 | 756.8 | 850.2 |
| 1–3 | 561.0 | 592.9 |
| 2–3 | 725.5 | 804.0 |

Distances are game world units. The reference arc is `500 * angle`, using
planet radius 500, rather than a traversable route over terrain. Global random
spawning has no minimum/maximum player separation and can place peers far apart.
These three positions are one observed sample, not a distribution guarantee.

## Four-tab limitation

An earlier four-tab run with default 3-second protection and enemies disabled
in local server memory reached Ember with three players. The fourth connected
to the same server session but exceeded the 120-second Snow-preview shader
preparation deadline before Ember entry. It is recorded as a failed four-player
run, not a successful four-player gameplay test. The successful three-player
run used a 240-second selection deadline and the smaller viewport above.

An initial high-graphics single-player attempt also died to enemies while
waiting on preparation. This motivated the user-requested temporary server
invulnerability, rather than overriding client health or bypassing loading.

## Artifacts and checks

- Runner: `frontend/scripts/test-ember-multiplayer-spawn-browser.mjs`.
- Successful report and three screenshots:
  `docs/performance/ember-multiplayer-spawn-webgl-invulnerable*`.
- Four-tab failure report and screenshots:
  `docs/performance/ember-multiplayer-spawn-webgl*` without `-invulnerable`.
- Run from `frontend` against the isolated audit backend:
  `$env:AUDIT_PLAYERS='3'; $env:AUDIT_INVULNERABLE='1'; node scripts/test-ember-multiplayer-spawn-browser.mjs`.
- `AUDIT_INVULNERABLE=1` expects the temporary audit backend described above;
  it verifies server protection and HP instead of suppressing enemies. The
  default mode disables enemies through local balance editing and requires a
  locally authorized balance editor (`USE_ADMIN=false` on the isolated server).
- Runner ESLint and `node --check`: passed.
- Normal-source `CombatAuthorityTest`: passed after restoring the 3-second
  protection constant, also restoring normal compiled backend classes.
- This run covers entry and stationary stability. It does not cover movement,
  combat correctness, repeated respawns or four-player simultaneous gameplay.
