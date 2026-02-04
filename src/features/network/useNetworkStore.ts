import { create } from 'zustand';
import type { NetworkStore } from './types';

export const useNetworkStore = create<NetworkStore>((set) => ({
    sendTransform: null,
    setSendTransform: (fn) => set({ sendTransform: fn }),
}));
