# Movement speed balance checkpoints

## Diagnosis

- Ember TPS movement uses `playerSettings.movementSpeed` (5), then progression, status, sprint, prone and aim multipliers. Aim reduces the unmodified speed to 3.75.
- NPC movement is server authoritative: `DedicatedRoomRuntime` spawns melee at 3.2 and elites at 2.4; `EnemyBalance` supplies ranged speed 2.8. The level multiplier rises from 1 to 1.6. Bosses use a separate fixed speed of 5.4.
- At the level cap, ordinary melee can reach 5.12, exceeding baseline player walking and aiming speeds. Bosses also exceed baseline walking speed. This is a tuning issue in independent player/NPC defaults.
- EnemyRenderer consumes server snapshots; changing its visual interpolation would not change authoritative NPC movement.

## Scope and checkpoints

1. Record diagnosis and balance targets (this commit).
2. Reduce melee 3.2 -> 2.56, elite 2.4 -> 1.92, ranged 2.8 -> 2.24 and boss 5.4 -> 4.32 (20%). Preserve level curves, projectiles and status effects. Validate backend enemy tests.
3. Increase shared player walking speed 5 -> 6 (20%): TPS sprint 8 -> 9.6, aim 3.75 -> 4.5, prone 1.75 -> 2.1. Snow movement uses the separate maxMovementSpeed (10), so its normal movement and dash cap remain unchanged. Validate frontend compilation and gameplay regression scripts.

Firestore `gameBalance/ember` can override ranged speed and the enemy level curve. These are default changes; no remote balance document is edited. Runtime playtesting is still needed to assess feel.

Checkpoint 2: enemy balance, behaviour, runtime and boss test suites passed with the reduced defaults.

Checkpoint 3: TPS movement reset and input ownership/release scripts passed. Walk/aim/sprint values and the unchanged snow speed cap were checked. ESLint passed for player constants; TypeScript and Vite production build passed. No interactive playtest performed.
