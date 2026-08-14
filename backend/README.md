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

Real environment variables are also supported:

```powershell
$env:FIREBASE_SERVICE_ACCOUNT_BASE64="<base64-encoded Firebase service account JSON>"
$env:FIREBASE_DATABASE_URL="https://<project-id>-default-rtdb.firebaseio.com"
$env:FIREBASE_WEB_API_KEY="<same Firebase web API key used by the frontend>"
$env:FRONTEND_ORIGIN="http://localhost:3000"
.\gradlew.bat bootRun
```

Never commit the service account JSON file or `.env`.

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
