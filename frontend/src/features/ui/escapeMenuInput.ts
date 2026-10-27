// A lock release and its Escape keyboard events belong to one menu action.
export function createEscapeMenuInput(initiallyLocked: boolean) {
  let locked = initiallyLocked;
  let lockSessionValid = initiallyLocked;
  let releaseOwnsEscape = false;
  let escapeReleasedWhileLocked = false;

  return {
    invalidateLockSession() {
      lockSessionValid = false;
    },
    pointerLockChanged(nextLocked: boolean, canOpen: boolean) {
      const released = locked && !nextLocked;
      const shouldOpen = released && lockSessionValid && canOpen;
      if (released) releaseOwnsEscape = canOpen && !escapeReleasedWhileLocked;
      if (nextLocked) {
        releaseOwnsEscape = false;
        escapeReleasedWhileLocked = false;
      }
      locked = nextLocked;
      lockSessionValid = nextLocked && canOpen;
      return shouldOpen;
    },
    escapeDown(currentlyLocked: boolean, canOpen: boolean) {
      if (currentlyLocked || locked || releaseOwnsEscape || !canOpen) return false;
      return true;
    },
    escapeUp() {
      releaseOwnsEscape = false;
      escapeReleasedWhileLocked = locked;
    },
  };
}
