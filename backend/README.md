# Planet Backend

Spring Boot backend for Planet. Email/password sign-up and login are handled by
the backend, which stores authenticated state in a Spring HTTP session. Firebase
Admin SDK access remains on the backend.

## Firebase Authentication Setup

1. In Firebase Console, enable the Email/Password sign-in provider.
2. Generate a service account key from **Project settings > Service accounts**.
3. For local development, copy `.env.example` to `.env` and fill in:

```text
FIREBASE_SERVICE_ACCOUNT_BASE64=<base64-encoded Firebase service account JSON>
FIREBASE_DATABASE_URL=https://<project-id>-default-rtdb.firebaseio.com
FIREBASE_WEB_API_KEY=<Firebase web API key>
FRONTEND_ORIGIN=http://localhost:3000
```

On Windows PowerShell, you can base64-encode the downloaded service account JSON with:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\firebase-service-account.json"))
```

The `.env` file is ignored by Git. Do not commit it.

4. Start the backend:

```powershell
.\gradlew.bat bootRun
```

When sharing a Firebase RTDB project with teammates or a deployed server, run
local dedicated-session state under a developer namespace instead of the root
`/serverLock` and `/sessions` paths:

```powershell
$env:DEDICATED_RTDB_ROOT_PATH="dev/<your-name>"
.\gradlew.bat bootRun
```

From cmd:

```cmd
cd /d <repo-path>\backend && set DEDICATED_RTDB_ROOT_PATH=dev/<your-name> && gradlew.bat bootRun
```

Leave `DEDICATED_RTDB_ROOT_PATH` empty to keep the existing `/serverLock` and
`/sessions` behavior. Do not manually delete an active root `/serverLock` to make
local startup work; use a namespace such as `dev/<your-name>` for local testing.

Real environment variables are also supported:

```powershell
$env:FIREBASE_SERVICE_ACCOUNT_BASE64="<base64-encoded Firebase service account JSON>"
$env:FIREBASE_DATABASE_URL="https://<project-id>-default-rtdb.firebaseio.com"
$env:FIREBASE_WEB_API_KEY="<same Firebase web API key used by the frontend>"
$env:FRONTEND_ORIGIN="http://localhost:3000"
.\gradlew.bat bootRun
```

Never commit the service account JSON file or `.env`.

## Dedicated Session RTDB Manual Verification

Run the automated backend tests first:

```powershell
.\gradlew.bat test
```

If the Gradle wrapper fails before compilation with a `.gradle\wrapper\dists\...\gradle-*.zip.lck` access error, treat it as a local Gradle cache/lock issue rather than a code failure. Close other Gradle/Java processes and rerun the same command.

Use a Firebase RTDB project or emulator configured through `FIREBASE_DATABASE_URL`, and record the RTDB state under the configured dedicated paths before and after each scenario. With the default `DEDICATED_RTDB_ROOT_PATH`, those paths are `/serverLock` and `/sessions`; with `DEDICATED_RTDB_ROOT_PATH=dev/<your-name>`, they are `/dev/<your-name>/serverLock` and `/dev/<your-name>/sessions`.

- [ ] Create one invite-only session, verify `{sessionsPath}/{sessionId}` stores `passwordHash` only, `members` as `{ playerId: true }`, `ownerServerId`, and numeric `createdAt`/`updatedAt`.
- [ ] Send more concurrent `session:join` requests than `maxPlayers`; verify only `maxPlayers` members are present and extra clients receive `SESSION_CONFLICT`.
- [ ] Repeat `session:join` for the same player; verify the member set is unchanged and no duplicate member data appears.
- [ ] Have the final two members leave at nearly the same time; verify the session node is removed once, room runtime state is cleared, and clients receive leave/session-list updates.
- [ ] Run many `session:autoJoin` requests against partly full auto-match sessions; verify candidates are selected by fewest available slots, then `createdAt`, a candidate that becomes full at transaction time falls through to the next candidate, and fallback creates a new auto session only after candidates are full/deleted.
- [ ] Point the backend at an unavailable RTDB URL, or block RTDB traffic, then attempt create/join; verify clients receive `SESSION_STORE_UNAVAILABLE` and no local empty-cache fallback opens.
- [ ] Block or deny reads of the configured sessions path, then start the backend; verify startup fails and Socket.IO does not open with an empty session cache.
- [ ] Restart the backend after creating sessions; verify session metadata hydrates from RTDB while runtime-only state such as transforms/snowballs starts empty.
- [ ] Simulate stale ownership by stopping the old backend long enough for `{serverLockPath}.lastHeartbeatAt` to exceed `dedicated.server-lock.stale-after-ms`, then start a new backend; verify only sessions with the previous `ownerServerId` are removed or hidden from `session:list`.
- [ ] Immediately after a new backend steals a stale lock, create a new session and verify its `ownerServerId` matches the new `{serverLockPath}.serverId` and it is not removed by stale cleanup.
- [ ] Delay or pause the running backend heartbeat briefly, then allow it to recover without another server stealing the lock; verify sessions owned by the current `serverId` are not deleted by that same backend.
- [ ] Force the configured server lock path to a different `serverId`/`leaseVersion` while the backend is running; verify the old backend detects lock loss on heartbeat, refuses new session work, and shuts down.
- [ ] Start with `FIREBASE_DATABASE_URL` empty while credentials are otherwise valid; verify application startup fails fast.

## Authentication API

```http
POST /api/auth/signup
POST /api/auth/login
Content-Type: application/json

{
  "email": "player@example.com",
  "password": "password"
}
```

Both endpoints create a Spring session and return the authenticated user. The
frontend sends the session cookie on subsequent API calls.

```http
GET /api/auth/session
POST /api/auth/logout
POST /api/auth/reset-password
```

## User Profile API

The frontend no longer accesses the Firestore `users` collection directly.
Authenticated profile requests are routed through:

```http
GET    /api/users/{uid}
PATCH  /api/users/me
DELETE /api/users/me
GET    /api/users/search/email?email=...
GET    /api/users/search/display-name?displayName=...
PATCH  /api/users/me/peer-id
GET    /api/users/{uid}/peer-id
```
