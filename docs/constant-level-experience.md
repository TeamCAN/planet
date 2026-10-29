# Constant level experience

- Base: latest fetched `origin/dev`, `dbb1e39b`.
- Branch: `fix/constant-level-experience/donghyeok` (regular checkout, no worktree).
- Cause: `PlayerProgression.required()` returns `20 + 10 * (level - 1)`.
- Change: preserve the initial requirement of 20 points and use it for every level below the cap. The requested 50 points was an example.
- Preserve overflow carry, one upgrade choice per gained level, level 100 cap, and zero experience/requirement at the cap.
- The frontend displays the authoritative `experienceToNext` snapshot; its initial requirement is already 20.

## Checkpoints

1. Record diagnosis and scope.
2. Add regression coverage for every level threshold and multi-level carry; reproduce failure before the fix.
3. Replace the increasing requirement, update the old curve fixture, and run backend and frontend progression checks.

All commits remain local. No push.

## Validation results

- Before the fix, both new regression tests failed: level 2 required 30 instead of 20; 65 total points reached level 3 instead of level 4.
- After the fix, `backend/gradlew.bat test` passed all 235 tests. This default task excludes the existing opt-in `combat-load` and `settings-integration` tags.
- Updated old curve expectations: 55 points leaves 15 at level 3; an elite drop grants two choices; 40 points reaches level 3 and leaves one choice after selecting once.
- `npm.cmd run test:progression` passed in `frontend`.
- `git diff --check` passed. Live gameplay was not manually exercised.
