# Refresh authentication routing

- Branch: `fix/refresh-auth-routing/donghyeok`, based on the latest `origin/dev` (`dbb1e39b`).
- Cause: scene persistence restores gameplay before authentication. The auth listener sends restored members to Entry, skips the initial signed-out reset, and restores anonymous users into the saved scene. Development builds also skip signed-out resets.
- Expected: the first auth check routes a valid member session to `PLANET_SELECT`; signed-out, anonymous, rejected, and failed sessions route to `ENTRY`, regardless of the saved scene or build mode.
- Preserve subsequent sign-in/nickname entry and guest entry flows. Restore the member nickname when bypassing Entry.
- Checkpoint 1: diagnosis and failing auth-listener regression coverage.
- Checkpoint 2: startup routing, nickname restoration, and verification.
- No push is performed.

## Verification

- Reproduced the original failure: a restored member starting at `ENTRY` stayed there instead of reaching `PLANET_SELECT`.
- Passed `node src/scripts/_test-refresh-auth-routing.mjs`: 50 startup combinations across five saved scenes, five auth outcomes, and development/production modes. Also covers subsequent login, subsequent guest entry, profile-fetch failure, and sign-out while a profile request is pending.
- Passed `npx.cmd tsc -b` and ESLint for both changed code files.
- Passed `npm.cmd run build` (TypeScript and production Vite bundle).
- The listener test runs the actual hook with mocked Firebase, backend, and stores.

## Headless browser follow-up

- Used the existing frontend at `http://localhost:3000` and backend at port `8080`, with a separate headless Chrome profile and temporary Firebase accounts.
- The first browser run passed 11 member/signed-out refresh checks with real Firebase and backend requests, including nickname restoration and account cleanup.
- Additional anonymous-session coverage reproduced a UI defect: `ENTRY` rendered the guest nickname card instead of the login form because startup called `restoreGuest`.
- Fixed anonymous startup to return to Entry without marking the UI as guest. Subsequent explicit guest entry still restores the anonymous identity.
- Added an assertion for the initial guest flag to the listener regression test.
- Final browser run passed 13 refresh checks: five signed-out saved scenes, five member saved scenes, anonymous startup, return after anonymous cleanup, and return after member logout. The normal login form also successfully reauthenticated the temporary member before testing restoration.
- Confirmed the restored member nickname, waited for the loading overlay to disappear and the planet selector to become interactive, and visually inspected `validation/refresh-auth/member-restored.png`.
- No uncaught browser exceptions. Temporary test accounts and their profiles/settings were removed, including one account left by an intermediate test-runner failure.
- Passed the listener regression test, TypeScript build check, and targeted ESLint after the guest fix.
- Re-run against existing servers: `cd frontend` then `node scripts/test-refresh-auth-browser.mjs`. Optional `PLANET_TEST_ORIGIN` and `CHROME_PATH` override the local defaults. This runner creates and deletes its own temporary Firebase accounts.
