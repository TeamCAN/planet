// A room switch may leave the old room and join the new one. Each side can
// verify the RTDB lease and persist membership, with a 10-second timeout per call.
// Keep the admission listener alive long enough to receive the server's error.
export const SESSION_ENTRY_TIMEOUT_MS = 45000;

export class SessionEntryError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'SessionEntryError';
    this.code = code;
  }
}

export function planetEntryErrorMessage(error: unknown): string {
  if (error instanceof SessionEntryError) {
    if (error.code === 'SESSION_STORE_UNAVAILABLE') {
      return 'The session server cannot reach its storage. Please try again shortly.';
    }
    if (error.code === 'SESSION_TIMEOUT') return 'Could not join a session. Please try again.';
    return error.message;
  }
  if (error instanceof Error && error.message === 'Session connection timed out') {
    return 'Could not join a session. Please try again.';
  }
  return 'Planet entry failed. Please try again.';
}
