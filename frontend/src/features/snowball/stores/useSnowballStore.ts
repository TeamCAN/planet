import { create } from "zustand";
import { snowballSettings } from "../constants";
import { calculateSnowballRadius, INITIAL_SNOWBALL_SCORE, MIN_SNOWBALL_SCORE } from "../score";

// Serializable snapshot of a single snowball's transform/size, used for sync/display
export interface SnowballData {
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number };
    radius: number;
}

interface SnowballState {
    score: number;
    radius: number;
    movementSpeed: number;
    pendingScoreReward: number;
    isAccelerating: boolean;
    isDecelerating: boolean;
    invulnerableUntil: number;
    snowballs: Record<string, SnowballData>;
    setScore: (score: number) => void;
    queueScoreReward: (amount: number) => void;
    consumeScoreReward: () => number;
    setPhysicsState: (isAccelerating: boolean, isDecelerating: boolean) => void;
    setMovementSpeed: (speed: number) => void;
    startInvulnerability: () => void;
    expireInvulnerability: () => void;
    resetLocalSnowball: () => void;
    updateSnowball: (peerId: string, data: SnowballData) => void;
    removeSnowball: (peerId: string) => void;
}

let invulnerabilityTimer: ReturnType<typeof setTimeout> | null = null;
const handleVisibilityChange = () => {
    if (typeof document !== 'undefined' && !document.hidden) {
        useSnowballStore.getState().expireInvulnerability();
    }
};
const stopInvulnerabilityTimer = () => {
    if (invulnerabilityTimer) clearTimeout(invulnerabilityTimer);
    invulnerabilityTimer = null;
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', handleVisibilityChange);
};

// Global store for the local player's snowball state (size, speed, physics flags)
// plus a lookup table of other players' snowballs for rendering/scoring.
export const useSnowballStore = create<SnowballState>((set, get) => ({
    score: INITIAL_SNOWBALL_SCORE,
    radius: snowballSettings.initialRadius,
    movementSpeed: 5,
    pendingScoreReward: 0,
    isAccelerating: false,
    isDecelerating: false,
    invulnerableUntil: 0,
    snowballs: {},
    setScore: (score) => set((state) => {
        const safeScore = Math.max(MIN_SNOWBALL_SCORE, Number.isFinite(score) ? score : INITIAL_SNOWBALL_SCORE);
        if (state.score === safeScore) return state;
        return { score: safeScore, radius: calculateSnowballRadius(safeScore) };
    }),
    queueScoreReward: (amount) => set((s) => Number.isFinite(amount) && amount > 0
        ? { pendingScoreReward: s.pendingScoreReward + amount }
        : s),
    consumeScoreReward: () => {
        const reward = get().pendingScoreReward;
        if (!(reward > 0)) return 0;
        set({ pendingScoreReward: 0 });
        return reward;
    },
    setPhysicsState: (isAccelerating, isDecelerating) => set((s) =>
        (s.isAccelerating === isAccelerating && s.isDecelerating === isDecelerating) ? s : { isAccelerating, isDecelerating }),
    setMovementSpeed: (speed) => set((s) => (s.movementSpeed === speed) ? s : { movementSpeed: speed }),
    startInvulnerability: () => {
        const invulnerableUntil = Date.now() + snowballSettings.invulnerabilityDuration * 1000;
        stopInvulnerabilityTimer();
        set({ invulnerableUntil });
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', handleVisibilityChange);
        invulnerabilityTimer = setTimeout(() => get().expireInvulnerability(), snowballSettings.invulnerabilityDuration * 1000);
    },
    expireInvulnerability: () => {
        if (!get().invulnerableUntil || Date.now() < get().invulnerableUntil) return;
        stopInvulnerabilityTimer();
        set({ invulnerableUntil: 0 });
    },
    resetLocalSnowball: () => {
        stopInvulnerabilityTimer();
        set({
        score: INITIAL_SNOWBALL_SCORE,
        radius: snowballSettings.initialRadius,
        movementSpeed: 5,
        pendingScoreReward: 0,
        isAccelerating: false,
        isDecelerating: false,
        invulnerableUntil: 0,
        });
    },
    updateSnowball: (peerId, data) => set((state) => ({
        snowballs: { ...state.snowballs, [peerId]: data }
    })),
    // Removes a peer's snowball entry (e.g. on disconnect) from the map
    removeSnowball: (peerId) => set((state) => {
        const newSnowballs = { ...state.snowballs };
        delete newSnowballs[peerId];
        return { snowballs: newSnowballs };
    }),
}));
