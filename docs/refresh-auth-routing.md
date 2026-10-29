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
- The listener test runs the actual hook with mocked Firebase, backend, and stores. Live browser authentication is not covered.
