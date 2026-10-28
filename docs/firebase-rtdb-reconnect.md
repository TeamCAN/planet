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
