# Planet Backend

Spring Boot backend for Planet. Email/password sign-up and login are handled by
the backend, which stores authenticated state in a Spring HTTP session. Firebase
Admin SDK access remains on the backend.

## Firebase Authentication Setup

1. In Firebase Console, enable the Email/Password sign-in provider.
2. Generate a service account key from **Project settings > Service accounts**.
3. For quick local development, save the key as:

```text
src/main/resources/firebase-service-account.json
```

This file is ignored by Git. Do not commit it.

4. Start the backend:

```powershell
.\gradlew.bat bootRun
```

Optional environment-variable based setup is still supported:

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\to\firebase-service-account.json"
$env:FIREBASE_WEB_API_KEY="<same Firebase web API key used by the frontend>"
$env:FRONTEND_ORIGIN="http://localhost:3000"
.\gradlew.bat bootRun
```

Never commit the service account JSON file.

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
