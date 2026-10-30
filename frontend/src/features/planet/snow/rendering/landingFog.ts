import { MathUtils } from 'three';
import { TRANSITION_MS } from '@/scenes/stores/useEntryUiStore';

const MAX_REVEAL_WAIT_MS = 1500;
const CLEAR_DURATION_MS = 5000;
const CLEAR_SPEED = 1.15;

export function createLandingFogState() {
  return { version: -1, strength: 0, clearStartedAt: null as number | null, clearStrength: 0 };
}

/** A reveal is irreversible for one flight and uses wall time, including stalled frames. */
export function updateLandingFog(
  state: ReturnType<typeof createLandingFogState>,
  { now, motion, enabled, gameplay, revealActive, transitionComplete }: {
    now: number;
    motion: { target: number; version: number; startedAt: number };
    enabled: boolean;
    gameplay: boolean;
    revealActive: boolean;
    transitionComplete: boolean;
  },
) {
  if (state.version !== motion.version || !enabled || motion.target !== 2) {
    Object.assign(state, createLandingFogState(), { version: motion.version });
  }
  if (!enabled || motion.target !== 2) return 0;

  const deadline = motion.startedAt + TRANSITION_MS.planetLaunch + MAX_REVEAL_WAIT_MS;
  if (state.clearStartedAt === null) {
    state.strength = MathUtils.smoothstep(
      (now - motion.startedAt) / TRANSITION_MS.planetLaunch, 0.85, 0.94,
    );
    // The launch target stays at 2 throughout gameplay. Never rely solely on
    // the overlay's reveal signal to stop holding the landing mask.
    if (gameplay && (revealActive || transitionComplete || now >= deadline)) {
      state.clearStartedAt = Math.min(now, deadline);
      state.clearStrength = state.strength;
    }
  }
  if (state.clearStartedAt !== null) {
    const elapsed = Math.max(0, now - state.clearStartedAt);
    state.strength = elapsed >= CLEAR_DURATION_MS
      ? 0 : state.clearStrength * Math.exp(-CLEAR_SPEED * elapsed / 1000);
  }
  return state.strength;
}
