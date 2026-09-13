import { create } from 'zustand';
import type { NetworkTransform } from '@/features/network/types';

/** 원격 플레이어 스토어 인터페이스 */
interface RemotePlayersStore {
    remotePlayers: Record<string, NetworkTransform>;
    updateRemotePlayer: (id: string, transform: NetworkTransform) => void;
    updateRemotePlayers: (updates: ReadonlyMap<string, NetworkTransform>) => void;
    removeRemotePlayer: (id: string) => void;
}

export const useRemotePlayerStore = create<RemotePlayersStore>((set) => ({
    remotePlayers: {},

    updateRemotePlayer: (id, transform) =>
        set((state) => ({
            remotePlayers: { ...state.remotePlayers, [id]: transform }
        })),

    updateRemotePlayers: (updates) => {
        if (updates.size === 0) return;
        set((state) => {
            const remotePlayers = { ...state.remotePlayers };
            updates.forEach((transform, id) => {
                remotePlayers[id] = transform;
            });
            return { remotePlayers };
        });
    },

    // Drop the given peer's transform entry from the map (e.g. on disconnect).
    removeRemotePlayer: (id) =>
        set((state) => {
            const { [id]: removed, ...rest } = state.remotePlayers;
            return { remotePlayers: rest };
        }),
}));
