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
    snowballs: Record<string, SnowballData>;
    setRadius: (radius: number) => void;
    addBonusScore: (amount: number) => void;
    setPhysicsState: (isAccelerating: boolean, isDecelerating: boolean) => void;
    setMovementSpeed: (speed: number) => void;
    resetLocalSnowball: () => void;
    updateSnowball: (peerId: string, data: SnowballData) => void;
    removeSnowball: (peerId: string) => void;
}

// Global store for the local player's snowball state (size, speed, physics flags)
// plus a lookup table of other players' snowballs for rendering/scoring.
export const useSnowballStore = create<SnowballState>((set) => ({
    radius: snowballSettings.initialRadius,
    movementSpeed: 5,
    bonusScore: 0,
    isAccelerating: false,
    isDecelerating: false,
    snowballs: {},
    setRadius: (radius) => set((s) => (s.radius === radius) ? s : { radius }),
    addBonusScore: (amount) => set((s) => amount > 0 ? { bonusScore: s.bonusScore + amount } : s),
    setPhysicsState: (isAccelerating, isDecelerating) => set((s) =>
        (s.isAccelerating === isAccelerating && s.isDecelerating === isDecelerating) ? s : { isAccelerating, isDecelerating }),
    setMovementSpeed: (speed) => set((s) => (s.movementSpeed === speed) ? s : { movementSpeed: speed }),
    resetLocalSnowball: () => set({
        radius: snowballSettings.initialRadius,
        movementSpeed: 5,
        bonusScore: 0,
        isAccelerating: false,
        isDecelerating: false,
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
