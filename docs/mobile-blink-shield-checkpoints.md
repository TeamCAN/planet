# Mobile blink and shield migration

- Branch: `feature/mobile-blink-shield/donghyeok`.
- Convention: `type: description`, no scope parentheses. Never push.
- Cause: blink only detects two boost edges; sprint lock cannot provide a dedicated blink tap. Shield only has the Q-labelled HUD action, outside mobile combat controls.
- Checkpoint 1: diagnosis and scope.
- Checkpoint 2: one-shot touch blink input, consumed by the existing movement/collision path. Movement reset regression passed.
- Checkpoint 3: matching round glass buttons, cooldown/active labels, layout editing and frontend/backend settings migration preserving previous custom positions.
- Existing graphics, rear-view and PWA working changes are excluded from these commits.
- Physical device gameplay validation remains manual.

## Verification completed

- `npx.cmd tsx src/scripts/_test-tps-movement-reset.ts`: passed; sprint-held blink, cooldown, queued-input reset.
- `npm.cmd run test:settings`: passed; shared contract and previous Ember custom-position preservation.
- `npx.cmd tsc -b` and `npm.cmd run build`: passed.
- `gradlew.bat test --tests com.example.planet_server.settings.UserSettingsServiceTest`: passed, including old Ember layout migration.
- Headless Chrome mobile UI fixture: touch-down invokes blink and shield while reusing the real MobileControls component; button bounds stay inside viewport. Screenshot inspected (`backend/build/mobile-skills.png`, local ignored artifact).
- This fixture uses mocked progression/network state; it does not validate live multiplayer shield authority or physical-device ergonomics.
- `git diff --check`: passed. Existing staged PWA changes restored and excluded. No push performed.
