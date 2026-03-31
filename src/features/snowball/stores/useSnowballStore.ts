import { create } from "zustand";

export interface SnowballData {
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number; w: number };
    radius: number;
}

interface SnowballState {
    radius: number; // 로컬 플레이어 반지름 (카메라 거리 계산용)
    setRadius: (radius: number) => void;
    snowballs: Record<string, SnowballData>;
    updateSnowball: (peerId: string, data: SnowballData) => void;
    removeSnowball: (peerId: string) => void;
}

export const useSnowballStore = create<SnowballState>((set) => ({
    radius: 0.5,
    setRadius: (radius) => set({ radius }),
    snowballs: {},
    updateSnowball: (peerId, data) => set((state) => ({
        snowballs: { ...state.snowballs, [peerId]: data }
    })),
    removeSnowball: (peerId) => set((state) => {
        const newSnowballs = { ...state.snowballs };
        delete newSnowballs[peerId];
        return { snowballs: newSnowballs };
    }),
}));
