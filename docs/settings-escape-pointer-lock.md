# Settings Escape pointer lock

- Branch: `fix/settings-escape-pointer-lock/donghyeok`.
- Cause: `EscapeMenu.handleEscape` calls `resume()` when settings are open. On desktop, `resume()` requests pointer lock before closing settings.
- Expected: Escape closes settings while leaving the pointer unlocked. Explicit resume controls keep their existing lock behavior.
- Checkpoint 1: record diagnosis and scope.
- Checkpoint 2: separate Escape closing from resume and verify input handling and TypeScript checks.
- Existing unrelated working tree changes are excluded from these commits. No push is performed.

## Verification

- Escape closing invalidates pending resume results and the lock session, closes settings, and releases an existing lock without requesting a new one.
- Passed: Escape input transition tests, `tsc -b`, and ESLint for the changed TypeScript files.
- Passed: isolated headless Chrome modal suite, including Escape close/reopen without a lock request, nested editor Escape, focus trapping, and explicit close controls.
- Updated the existing browser test's close-button lookup to support its current SVG icon.
- The broader modal runner passed modal, spawn-failure, and planet-return checks, then lost its browser target during the unrelated spawn-hook suite. The isolated modal runner exited successfully.
