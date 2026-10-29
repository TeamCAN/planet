# Firebase RTDB disconnect and recovery diagnosis

## Observed incident (2026-10-28, Asia/Seoul)

- Backend socket reset was followed by repeated TCP connect timeouts to Firebase, not an authentication rejection or a session/planet identity error.
- At 21:29:52 and 21:30:04, autoJoin spent about 10 seconds verifying the lease and performed no session-store call or initial sync.
- Windows WLAN-AutoConfig event 8003 records a user-initiated Wi-Fi reconnection at 21:31:40 (reason code 3), followed by WLAN event 8001 and network connectivity restoration. This identifies a local network reconnection near recovery; it does not prove which wireless/router/upstream segment caused the original outage.
- A later live two-context Chrome test completed real Snow and Ember admissions in distinct rooms. Current backend TCP connections to Firebase port 443 are established.
- Dependency inspection resolves Firebase Admin 9.7.0 and Netty 4.2.12.Final consistently. The incident contains TCP reset/connect timeout exceptions, not linkage, TLS certificate or permission errors. No unsupported SDK-version change is justified by this evidence.

## Confirmed application recovery defect

`FirebaseDedicatedServerLease.heartbeat()` starts a new refresh on every scheduler tick. `future.get(10s)` timing out does not finish the Firebase operation. The existing code overwrites `pendingHeartbeat` on the next tick, so an outage accumulates live listeners/transactions and loses tracking of prior refreshes. Completion of an old refresh with a lock-loss error can also go unobserved.

There is no `.info/connected` observer, so the application has no concise disconnect/recovery timeline and keeps submitting new dedicated operations while its RTDB transport is known to be unavailable.

## Work checkpoints

1. Record incident evidence and confirmed recovery defect.
2. Reproduce pending-refresh accumulation and delayed lock loss with controlled Firebase futures.
3. Keep one pending heartbeat until its result is observed; reject new dedicated operations during observed disconnects; log connection/recovery transitions without tokens or private network identity.
4. Test initial connection, disconnect/reconnect, repeated outage ticks, delayed lock loss and admission protection. Keep mandatory ownership validation.

SDK references: https://raw.githubusercontent.com/firebase/firebase-admin-java/v9.7.0/src/main/java/com/google/firebase/database/connection/NettyWebSocketClient.java and https://raw.githubusercontent.com/firebase/firebase-admin-java/v9.7.0/src/main/java/com/google/firebase/database/connection/WebsocketConnection.java. Release notes: https://firebase.google.com/support/release-notes/admin/java.

## Implemented behavior and verification

- Heartbeat has one pending SDK refresh. A wait timeout does not overwrite it; completion is cleared only after its result is consumed. This also covers completion racing timeout handling and delayed ownership loss.
- FirebaseAdminProvider observes `.info/connected`. Initial SDK startup can complete its first handshake; after an observed disconnect, dedicated lease/store operations fail immediately instead of adding offline work. Reconnection reopens admission. Ownership checks remain mandatory.
- Connection transitions log the database host and offline duration without credentials, SSID, MAC address or user identifiers. SDK automatic reconnect is preserved; no network settings, dependencies or running server processes were changed.
- The original implementation failed both new accumulation and delayed-lock-loss tests. The corrected implementation passes them plus a timeout/completion race regression.
- A read-only live test used a separate JVM Firebase client and performed three SDK goOffline/goOnline cycles. Recovered authenticated reads took 736?854 ms; disconnected operations were rejected in 0?2 ms. It never acquired a lease, wrote application data, interrupted the running backend, or changed OS connectivity. Evidence: `docs/validation/session-planet-isolation/rtdb-reconnect-live.json`.
- Sanitized Windows event evidence is in `docs/validation/session-planet-isolation/rtdb-network-incident.json`. It records reconnection, not proof that Wi-Fi hardware caused the initial reset.

The optional live test runs only with PLANET_RTDB_LIVE_TEST=true and loads existing backend environment credentials in memory. Its normal-suite skip is intentional. The running bootRun process must be restarted to load the new backend classes; the separate live probe already exercised the updated provider and guard.

Physical network availability is outside these code changes. The exact initial failure hop remains unproven. These changes correct the demonstrated server recovery defects and provide the connection timeline needed for a future transport incident.

Final default backend suite: 248 discovered tests, 247 passed, 0 failed, 1 intentionally skipped opt-in live test. The opt-in live test was run separately and passed all three disconnect/reconnect cycles.
