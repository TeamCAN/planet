// planet/src/features/network/useNetworkStore.ts
import { create } from 'zustand';

interface NetworkStore {
    sendTransform: ((
        position: { x: number; y: number; z: number },
        quaternion: { x: number; y: number; z: number; w: number }
    ) => void) | null;

    setSendTransform: (fn: (
        position: { x: number; y: number; z: number },
        quaternion: { x: number; y: number; z: number; w: number }
    ) => void) => void;
}

export const useNetworkStore = create<NetworkStore>((set) => ({
    sendTransform: null,
    setSendTransform: (fn) => set({ sendTransform: fn }),
}));
