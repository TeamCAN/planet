# Refresh authentication routing

- Branch: `fix/refresh-auth-routing/donghyeok`, based on the latest `origin/dev` (`dbb1e39b`).
- Cause: scene persistence restores gameplay before authentication. The auth listener sends restored members to Entry, skips the initial signed-out reset, and restores anonymous users into the saved scene. Development builds also skip signed-out resets.
- Expected: the first auth check routes a valid member session to `PLANET_SELECT`; signed-out, anonymous, rejected, and failed sessions route to `ENTRY`, regardless of the saved scene or build mode.
- Preserve subsequent sign-in/nickname entry and guest entry flows. Restore the member nickname when bypassing Entry.
- Checkpoint 1: diagnosis and failing auth-listener regression coverage.
- Checkpoint 2: startup routing, nickname restoration, and verification.
- No push is performed.
