import type { EnemyProjectileImpact, EnemyProjectileState, EnemyProjectilesPayload } from '@/features/network/types';

// Server-simulated enemy shots arrive 20 times a second. They only feed a renderer that reads them
// every frame, so they stay out of React state like the other high-rate network caches.
const MAX_PENDING_IMPACTS = 64;

let latestShots: EnemyProjectileState[] = [];
let latestReceivedAt = 0;
const pendingImpacts: EnemyProjectileImpact[] = [];

export function receiveEnemyProjectiles(payload: EnemyProjectilesPayload) {
  latestShots = payload.projectiles ?? [];
  latestReceivedAt = performance.now();
  for (const impact of payload.impacts ?? []) {
    pendingImpacts.push(impact);
    if (pendingImpacts.length > MAX_PENDING_IMPACTS) pendingImpacts.shift();
  }
}

export function getEnemyProjectiles() {
  return { shots: latestShots, receivedAt: latestReceivedAt };
}

export function drainEnemyProjectileImpacts() {
  return pendingImpacts.splice(0);
}

export function clearEnemyProjectiles() {
  latestShots = [];
  latestReceivedAt = 0;
  pendingImpacts.length = 0;
}
