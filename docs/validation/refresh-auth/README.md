# Refresh authentication browser verification

The headless Chrome runner uses the running development frontend and real Firebase/backend authentication. It uses a separate Chrome profile, creates temporary test identities, and removes them after verification.

- `report.json`: final results for 13 refresh checks, uncaught browser exceptions, and temporary account cleanup.
- `signed-out.png`: login form after reloading a stored gameplay scene without a member session.
- `member-restored.png`: rendered and interactive planet selector after reloading a stored gameplay scene with a valid member session.

Run from `frontend`: `node scripts/test-refresh-auth-browser.mjs`.
