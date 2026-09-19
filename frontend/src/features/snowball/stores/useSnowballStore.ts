import { create } from "zustand";
import { snowballSettings } from "../constants";

// Serializable snapshot of a single snowball's transform/size, used for sync/display
export interface SnowballData {
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number };
    radius: number;
}

interface SnowballState {
    radius: number;
    movementSpeed: number;
    bonusScore: number;
    isAccelerating: boolean;
    isDecelerating: boolean;
    invulnerableUntil: number;
    snowballs: Record<string, SnowballData>;
    setRadius: (radius: number) => void;
    addBonusScore: (amount: number) => void;
    setPhysicsState: (isAccelerating: boolean, isDecelerating: boolean) => void;
    setMovementSpeed: (speed: number) => void;
    startInvulnerability: () => void;
    resetLocalSnowball: () => void;
    updateSnowball: (peerId: string, data: SnowballData) => void;
    removeSnowball: (peerId: string) => void;
}

let invulnerabilityTimer: ReturnType<typeof setTimeout> | null = null;

// Global store for the local player's snowball state (size, speed, physics flags)
// plus a lookup table of other players' snowballs for rendering/scoring.
export const useSnowballStore = create<SnowballState>((set) => ({
    radius: snowballSettings.initialRadius,
    movementSpeed: 5,
    bonusScore: 0,
    isAccelerating: false,
    isDecelerating: false,
    invulnerableUntil: 0,
    snowballs: {},
    setRadius: (radius) => set((s) => (s.radius === radius) ? s : { radius }),
    addBonusScore: (amount) => set((s) => amount > 0 ? { bonusScore: s.bonusScore + amount } : s),
    setPhysicsState: (isAccelerating, isDecelerating) => set((s) =>
        (s.isAccelerating === isAccelerating && s.isDecelerating === isDecelerating) ? s : { isAccelerating, isDecelerating }),
    setMovementSpeed: (speed) => set((s) => (s.movementSpeed === speed) ? s : { movementSpeed: speed }),
    startInvulnerability: () => {
        const invulnerableUntil = Date.now() + snowballSettings.invulnerabilityDuration * 1000;
        if (invulnerabilityTimer) clearTimeout(invulnerabilityTimer);
        set({ invulnerableUntil });
        invulnerabilityTimer = setTimeout(() => {
            set((state) => state.invulnerableUntil === invulnerableUntil
                ? { invulnerableUntil: 0 }
                : state);
            invulnerabilityTimer = null;
        }, snowballSettings.invulnerabilityDuration * 1000);
    },
    resetLocalSnowball: () => set({
        radius: snowballSettings.initialRadius,
        movementSpeed: 5,
        bonusScore: 0,
        isAccelerating: false,
        isDecelerating: false,
        invulnerableUntil: 0,
    }),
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
