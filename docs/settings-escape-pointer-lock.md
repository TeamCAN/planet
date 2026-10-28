# Settings Escape pointer lock

- Branch: `fix/settings-escape-pointer-lock/donghyeok`.
- Cause: `EscapeMenu.handleEscape` calls `resume()` when settings are open. On desktop, `resume()` requests pointer lock before closing settings.
- Expected: Escape closes settings while leaving the pointer unlocked. Explicit resume controls keep their existing lock behavior.
- Checkpoint 1: record diagnosis and scope.
- Checkpoint 2: separate Escape closing from resume and verify input handling and TypeScript checks.
- Existing unrelated working tree changes are excluded from these commits. No push is performed.
