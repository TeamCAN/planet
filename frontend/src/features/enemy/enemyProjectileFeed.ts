import type { EnemyProjectileImpact, EnemyProjectileState, EnemyProjectilesPayload } from '@/features/network/types';

// Server-simulated enemy shots arrive 20 times a second. They only feed a renderer that reads them
// every frame, so they stay out of React state like the other high-rate network caches.
const MAX_PENDING_IMPACTS = 64;

const snapshot: { shots: EnemyProjectileState[]; receivedAt: number } = { shots: [], receivedAt: 0 };
const NO_IMPACTS: readonly EnemyProjectileImpact[] = Object.freeze([]);
const pendingImpacts: EnemyProjectileImpact[] = [];

export function receiveEnemyProjectiles(payload: EnemyProjectilesPayload) {
  snapshot.shots = payload.projectiles ?? [];
  snapshot.receivedAt = performance.now();
  for (const impact of payload.impacts ?? []) {
    pendingImpacts.push(impact);
    if (pendingImpacts.length > MAX_PENDING_IMPACTS) pendingImpacts.shift();
  }
}

export function getEnemyProjectiles() {
  return snapshot;
}

export function drainEnemyProjectileImpacts() {
  return pendingImpacts.length > 0 ? pendingImpacts.splice(0) : NO_IMPACTS;
}

export function clearEnemyProjectiles() {
  snapshot.shots = [];
  snapshot.receivedAt = 0;
  pendingImpacts.length = 0;
}
