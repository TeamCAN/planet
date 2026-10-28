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
