export const PLAYER_STUN_DURATION_MS = 1500;

const stunUntil = new Map<string, number>();

export function stunPlayer(playerId: string, now = Date.now()) {
  if (!playerId) return;
  stunUntil.set(playerId, Math.max(stunUntil.get(playerId) ?? 0, now + PLAYER_STUN_DURATION_MS));
}

export function isPlayerStunned(playerId: string, now = Date.now()) {
  return getPlayerStunRemainingMs(playerId, now) > 0;
}

export function getPlayerStunRemainingMs(playerId: string, now = Date.now()) {
  return playerId ? Math.max(0, (stunUntil.get(playerId) ?? 0) - now) : 0;
}

export function clearPlayerStuns() {
  stunUntil.clear();
}
