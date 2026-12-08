import { create } from 'zustand';
import type { NetworkTransform } from '@/features/network/types';

/** 원격 플레이어 스토어 인터페이스 */
interface RemotePlayersStore {
    remotePlayers: Record<string, NetworkTransform>;
    remoteHealth: Record<string, { hp: number; revision: number }>;
    updateRemoteHealth: (id: string, hp: number, revision: number) => void;
    clearRemoteHealth: () => void;
    updateRemotePlayer: (id: string, transform: NetworkTransform) => void;
    updateRemotePlayers: (transforms: ReadonlyMap<string, NetworkTransform>) => void;
    removeRemotePlayer: (id: string) => void;
}

const sameTransform = (a: NetworkTransform | undefined, b: NetworkTransform) => Boolean(
    a
    && a.position.x === b.position.x
    && a.position.y === b.position.y
    && a.position.z === b.position.z
    && a.rotation.x === b.rotation.x
    && a.rotation.y === b.rotation.y
    && a.rotation.z === b.rotation.z
    && a.rotation.w === b.rotation.w
    && Boolean(a.isProne) === Boolean(b.isProne)
    && a.appearance?.height === b.appearance?.height
    && a.appearance?.hat === b.appearance?.hat
    && a.appearance?.eyes === b.appearance?.eyes
    && a.scene === b.scene
    && (a.bodyScale ?? 1) === (b.bodyScale ?? 1)
);

export const useRemotePlayerStore = create<RemotePlayersStore>((set) => ({
    remotePlayers: {},
    remoteHealth: {},
    updateRemoteHealth: (id, hp, revision) => set((state) => {
        const previous = state.remoteHealth[id];
        if (previous && (revision < previous.revision || (revision === previous.revision && hp === previous.hp))) return state;
        return { remoteHealth: { ...state.remoteHealth, [id]: { hp, revision } } };
    }),
    clearRemoteHealth: () => set({ remoteHealth: {} }),

    updateRemotePlayer: (id, transform) =>
        set((state) => sameTransform(state.remotePlayers[id], transform)
            ? state
            : { remotePlayers: { ...state.remotePlayers, [id]: transform } }),

    updateRemotePlayers: (transforms) =>
        set((state) => {
            let next = state.remotePlayers;
            transforms.forEach((transform, id) => {
                if (sameTransform(next[id], transform)) return;
                if (next === state.remotePlayers) next = { ...state.remotePlayers };
                next[id] = transform;
            });
            return next === state.remotePlayers ? state : { remotePlayers: next };
        }),

    // Drop the given peer's transform entry from the map (e.g. on disconnect).
    removeRemotePlayer: (id) =>
        set((state) => {
            const { [id]: removed, ...rest } = state.remotePlayers;
            const { [id]: removedHealth, ...remainingHealth } = state.remoteHealth;
            return { remotePlayers: rest, remoteHealth: remainingHealth };
        }),
}));
