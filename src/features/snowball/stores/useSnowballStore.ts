import { create } from "zustand";

interface SnowballState {
    radius: number;
    isAccelerating: boolean;
    isDecelerating: boolean;
    setRadius: (radius: number) => void;
    setPhysicsState: (isAccelerating: boolean, isDecelerating: boolean) => void;
}

export const useSnowballStore = create<SnowballState>((set) => ({
    radius: 0.5,
    isAccelerating: false,
    isDecelerating: false,
    setRadius: (radius) => set({ radius }),
    setPhysicsState: (isAccelerating, isDecelerating) => set({ isAccelerating, isDecelerating }),
}));
