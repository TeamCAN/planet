export const socketEvents = {
  joinSession: 'joinSession', leaveSession: 'leaveSession', networkMessage: 'networkMessage',
  requestInitialSync: 'requestInitialSync', joinedSession: 'joinedSession', initialSync: 'initialSync',
  worldState: 'worldState', playerLeave: 'playerLeave', sessionError: 'sessionError',
} as const;
