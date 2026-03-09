import { create } from "zustand";

interface SnowballState {
    radius: number;
    setRadius: (radius: number) => void;
}

export const useSnowballStore = create<SnowballState>((set) => ({
    radius: 0.5,
    setRadius: (radius) => set({ radius }),
}));
