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
ADMIN_UIDS=<comma-separated Firebase Authentication UIDs>
USE_ADMIN=true
DEDICATED_SERVER_OWNER_ID=<stable server ID>
DEDICATED_SERVER_OWNER_SECRET=<long random secret>
FRONTEND_ORIGIN=http://localhost:3000
```

On Windows PowerShell, you can base64-encode the downloaded service account JSON with:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\firebase-service-account.json"))
```

The `.env` file is ignored by Git. Do not commit it.

4. Start the backend in PowerShell:

```powershell
.\gradlew.bat bootRun
```

To stop it, type `stop` and press Enter in that terminal. Wait for
`Released dedicated server lock` and the Gradle prompt before starting it again.
On Windows, Ctrl+C during `gradlew.bat bootRun` can end the batch/Gradle task
before Spring runs its shutdown hook, leaving `serverLock` behind.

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

Each server needs a stable `DEDICATED_SERVER_OWNER_ID` and a long random
`DEDICATED_SERVER_OWNER_SECRET` in its local `.env` or systemd EnvironmentFile.
Keep both values across deployments of the same server. The secret is stored in
RTDB only as a SHA-256 hash. A restart with the same identity immediately gets
a new lease; a different owner can take over only after the previous heartbeat
has expired. The same owner ID with a different secret is always rejected.
`DEDICATED_SERVER_HEARTBEAT_INTERVAL_SECONDS` defaults to 10 and
`DEDICATED_SERVER_STALE_TIMEOUT_SECONDS` defaults to 60. A lock from the old
schema can be taken over after its `lastHeartbeatAt` expires. A lock without
any heartbeat requires manual investigation. The former
`DEDICATED_SERVER_LOCK_FORCE_TAKEOVER` setting has no effect.

Real environment variables are also supported:

```powershell
$env:FIREBASE_SERVICE_ACCOUNT_BASE64="<base64-encoded Firebase service account JSON>"
$env:FIREBASE_DATABASE_URL="https://<project-id>-default-rtdb.firebaseio.com"
$env:FIREBASE_WEB_API_KEY="<same Firebase web API key used by the frontend>"
$env:DEDICATED_SERVER_OWNER_ID="<stable server ID>"
$env:DEDICATED_SERVER_OWNER_SECRET="<long random secret>"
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
- [ ] Restart a backend with the same owner ID and secret; verify it acquires a new `leaseId` immediately and the old process cannot delete it during shutdown.
- [ ] Start a second backend with a different owner against a fresh lock; verify startup fails. Pause the first process beyond the stale timeout, then verify the second owner can take over.
- [ ] Start a second backend with the same owner ID and a different secret; verify startup fails even when the lock is stale.
- [ ] Force the configured server lock path to a different `leaseId` while the backend is running; verify the old backend detects lock loss on heartbeat, refuses new session work, and shuts down.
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

The user returned by sign-up, login, and session includes `role` (`admin` or
`player`). New accounts are players by default. To grant development UI access,
first create or identify an account, copy its UID from Firebase Console >
Authentication > Users, and add that UID to the backend-only `ADMIN_UIDS`
setting. Separate multiple UIDs with commas and restart the backend. Remove a
UID and restart to revoke access. Leave `ADMIN_UIDS` empty to grant nobody
admin access. With `USE_ADMIN=true`, guest sessions and accounts not listed
there remain in exploration mode. Never place this setting in the frontend
environment or commit it with real account UIDs.

`USE_ADMIN` controls whether the development mode toggle requires the admin
role. It defaults to `true`. With `true`, only listed admin accounts can toggle
development mode. With `false`, admin accounts, regular accounts, and Firebase
anonymous guests can all toggle it. Account roles remain unchanged. The backend
includes this policy in sign-up, login, and session responses; restart the
backend and refresh after changing it. No frontend rebuild is needed.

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

## User Settings API

The frontend no longer writes to the Firestore `settings` collection directly.
Graphics, audio and control values are stored through the authenticated
endpoints below, and the Admin SDK is the only writer.

```http
GET   /api/users/me/settings
PATCH /api/users/me/settings
```

`GET` returns the full `UserSettingsV2` document with `Cache-Control: no-store`.
Defaults are returned only when the document does not exist; a store failure is
never reported as "missing".

`PATCH` merges a partial change set under optimistic concurrency:

```http
PATCH /api/users/me/settings
Content-Type: application/json

{
  "schemaVersion": 2,
  "expectedRevision": 4,
  "changes": {
    "audio": { "masterVolume": 0.6 },
    "controls": { "invertY": true }
  }
}
```

- `changes` must not be empty. `audio` and `controls` merge field by field.
- `graphics` must be sent as a complete `{ preset, values }` pair, because the
  graphics settings are conflict-resolved as one coherent bundle.
- Unknown fields, `null`, and direct `uid` / `updatedAt` / `revision` writes are
  rejected with 400. Strings are never coerced into numbers.
- The write runs in a Firestore transaction: read, normalize legacy documents,
  compare `expectedRevision`, merge, validate the whole document, then store it
  with `revision + 1` and the server timestamp.
- A change identical to the stored value returns the current document without
  incrementing `revision`.
- A successful response carries the full stored document, so no follow-up `GET`
  is required.

Error responses share one shape; `current` is present on 409 only:

```json
{
  "code": "SETTINGS_REVISION_CONFLICT",
  "message": "...",
  "fieldErrors": {},
  "current": { }
}
```

| HTTP | code | Client behaviour |
|---|---|---|
| 400 | `SETTINGS_VALIDATION_FAILED` | Show field errors, stop retrying |
| 401 | `AUTH_REQUIRED` | Refresh the token once for the same UID, then stop syncing |
| 404 | `USER_PROFILE_NOT_FOUND` | Stop syncing when the profile is missing or deleted |
| 409 | `SETTINGS_REVISION_CONFLICT` | Re-merge unsaved intent onto `current` |
| 409 | `SETTINGS_SCHEMA_UNSUPPORTED` | Stop retrying, prompt the user to update |
| 503 | `SETTINGS_STORE_UNAVAILABLE` | Keep the applied values, queue locally and retry |
| 503 | `SETTINGS_DATA_INVALID` | Stop automatic retries; stored data needs repair |

Legacy `settings/{uid}` documents (no `schemaVersion`) are migrated to V2 inside
the same transaction. Valid `audio`, `mouseSensitivity` and `invertY` values are
carried over; `antialiasing`, `shadowQuality` and `renderDistance` are not
reinterpreted and fall back to the `high` preset, and `movementSpeed` is dropped.
Deleting a user profile deletes the settings document in the same batch.

### Firestore Emulator Verification

Concurrency, migration and deletion behaviour is covered by
`SettingsFirestoreIntegrationTest`, which is tagged `settings-integration` and
excluded from the normal `test` task. It refuses to run against anything but a
localhost emulator. Both the SDK host and emulator host are explicitly set to
the validated local address, using the SDK's emulator admin credentials.
The suite also races profile/settings batch deletion against PATCH ten times
and verifies neither document remains after both operations finish.

Start the isolated emulator from `backend/settings-emulator` — its
`firestore.rules` is a local test fixture that denies all client access and must
never be deployed to a real project:

```powershell
cd backend/settings-emulator
npx firebase-tools emulators:start --only firestore --project demo-planet-settings
```

Then, in a second shell:

```powershell
cd backend
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8189"
.\gradlew.bat settingsIntegrationTest
```

The task fails fast when `FIRESTORE_EMULATOR_HOST` is unset, so the suite can
never reach a production database. Note that `gradlew test` is cached as
UP-TO-DATE; use `--rerun-tasks` when re-verifying.
