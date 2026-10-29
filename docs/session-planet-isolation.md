# Session and planet isolation diagnosis

- Baseline: dbb1e39b (origin/dev), clean working directory.
- Session records and create/auto-match requests have no planet identity. Auto-match selects any public automatic session, so Snow and Ember players share one room, membership list, capacity, chat, snapshots and world state.
- NetworkManager starts matching in PLANET_SELECT and deliberately retains membership between the selector and either planet. A scene field on player transforms does not isolate room-wide events or initial snapshots.
- Existing generation/session event gates reject other session envelopes, but cannot distinguish planets inside the same room.

Checkpoints:
1. Record diagnosis.
2. Persist immutable session planet identity; partition matching and validate explicit joins; regression tests.
3. Send planet identity from clients, defer automatic matching until gameplay, handle planet transitions and verify builds/tests.

Verification covers same-planet matching, different-planet isolation, explicit join rejection, persistence, session switching and existing dedicated-server regressions. No push is performed.

## Implemented changes

- Session records, Firebase create/update/transaction writes and session views retain a planet identity. Legacy records default to PLANET.
- Automatic matching only considers the requested planet. Explicit joins validate the requested planet, and transforms from a different scene cannot enter or broadcast in that room.
- Clients match after entering gameplay, leave when returning to planet selection, and show sessions for the selected planet. Session selection enters the joined session's planet.
- Entry requests and success/failure responses share a request ID. Obsolete responses cannot complete a newer request, including requests for another session on the same planet. Leaving and transport disconnection cancel pending listeners.
- Session cleanup also clears chat history, item buffs and queued fixed-item pickup/debug-spawn events. These queues previously survived a world reset and could affect reused item IDs in another session.

## Verification

- Backend default test suite: 240 tests, 0 failures, 0 skipped (`gradlew.bat -p backend test`). Emulator/load suites remain opt-in as configured by the project.
- `npm run test:session-isolation`: admission response correlation, scene transitions, stale session envelopes, pending item events, chat history and item buff cleanup passed.
- `npm run test:combat` and `npm run test:network-activity`: passed, including live Socket.IO activity/reconnect coverage.
- TypeScript and production build: passed.
- Changed frontend files pass targeted ESLint except the existing `useServerNetwork.ts` findings: `react-hooks/set-state-in-effect` (1 error) and `react-hooks/exhaustive-deps` (1 warning). Both were reproduced against the unchanged origin/dev source; no new findings were introduced.
- Authenticated multi-user gameplay was not manually exercised. Frontend and backend changes must be applied together because the client now expects planet and entry-request metadata in admission responses.

## Commit checkpoints

1. `docs: record session planet isolation diagnosis`
2. `fix: isolate dedicated sessions by planet`
3. `fix: match clients only after choosing a planet`
4. `fix: correlate session entry requests and responses`
5. `fix: clear residual state when switching sessions`

No worktree was created and no push was performed.

## Landing admission regression (user console report)

The console reaches `socket-connected`, then `select-yielded`, and reports `Session connection timed out` after 20 seconds without `session-join-request`.
`PlanetSelectScreen` awaits session admission and initial sync before changing to the gameplay scene. Disabling selector auto-match without adding an explicit selected-planet admission request created a circular wait: the scene cannot change before joining, while auto-match cannot run before the scene changes.
The correction must explicitly admit the chosen planet before landing preparation and retain that exact admitted planet's room during the selector-to-gameplay transition. Merely restoring generic lobby auto-match would reintroduce cross-planet matching.

The landing regression is corrected by requesting admission with the explicitly selected planet before waiting for initial sync. `roomPlanet` tracks the admitted identity, so NetworkManager preserves a selector-to-gameplay session only when it belongs to the destination planet. Idle selection still performs no automatic matching. Resource-readiness retries reuse the admitted room instead of joining again.

Regression verification: `test:session-isolation` now includes selected-planet admission while the scene remains PLANET_SELECT, initial-sync waiting, matching-room retention, replacement of a ready room on another planet, delayed transport connection, offline access and request cancellation. The network-spawn script, network-activity tests and targeted lint also pass. Production build passes. Authenticated browser gameplay still requires a manual retest; the earlier automated coverage had omitted the landing admission dependency.

## Headless validation against the running services

Using two independent Chrome browser contexts against the already running frontend (3000) and backend Socket.IO (9092), anonymous guests completed actual UI admission and reached PLANET and EMBER_PLANET. Snow-to-selector emitted session:leave and received session:left; the following Ember admission used a different room. Concurrent Snow/Ember guests used distinct users and rooms and neither appeared in the other planet's player list. Sanitized frames, loading milestones and screenshots are stored in `docs/validation/session-planet-isolation/`.

The attached backend failure log shows a different failure: RTDB heartbeat transactions timed out and Firebase WebSocket connections reset. At 21:29:52 and 21:30:04 (Asia/Seoul), autoJoin spent roughly 10 seconds in verifyLease, with zero store calls and zero initial-sync time. Admission could not verify ownership while Firebase was unavailable. During the later headless run, Snow and Ember initial admission completed in under one second; this demonstrates recovery at test time, not elimination of the external connectivity failure.

The old client admission deadline was only 8 seconds, shorter than the backend's 10-second RTDB deadline. It discarded the pending request before the correlated storage error arrived. The admission deadline now allows 45 seconds for an old-room departure plus new-room entry (up to four sequential 10-second lease/store operations), preserves server error codes, and reports storage unavailability distinctly in the landing UI. Ownership verification remains mandatory.

A browser-local failure probe held the admission frames and delivered a correlated SESSION_STORE_UNAVAILABLE after 11 seconds. At 9 seconds the page was still waiting without an alert; after delivery it displayed the storage-specific error. This verifies the client deadline/error handling independently of real Firebase availability. The simulation is explicitly labeled in `delayed-storage-error.json` and did not modify the backend or Firebase.

After the simulated storage failure, clicking Select Planet again received session:joined and sync:initial and completed Snow gameplay-scene entry. A fresh Ember admission was also repeated against the final client code. `npm run test:session-isolation`, targeted lint for the error formatter/UI/test files, and the production build passed. Screenshots record the session HUD/scene transition; this check is about admission and isolation, not complete graphics validation.
