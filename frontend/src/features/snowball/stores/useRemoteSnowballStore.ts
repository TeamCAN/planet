import { create } from 'zustand';
import type { SnowballSyncPayload } from '@/features/network/types';

// ownerPeerId를 키로 사용 (1플레이어 = 1눈덩이)
type RemoteSnowballs = Record<string, SnowballSyncPayload>;

// Shallow equality check to avoid triggering re-renders when position hasn't changed
const sameVec3 = (
    a?: { x: number; y: number; z: number },
    b?: { x: number; y: number; z: number },
) => (
    a?.x === b?.x &&
    a?.y === b?.y &&
    a?.z === b?.z
);

// Shallow equality check to avoid triggering re-renders when rotation hasn't changed
const sameQuat = (
    a?: { x: number; y: number; z: number; w: number },
    b?: { x: number; y: number; z: number; w: number },
) => (
    a?.x === b?.x &&
    a?.y === b?.y &&
    a?.z === b?.z &&
    a?.w === b?.w
);

interface RemoteSnowballStore {
    snowballs: RemoteSnowballs;
    updateSnowball: (payload: SnowballSyncPayload) => void;
    updateSnowballs: (payloads: ReadonlyMap<string, SnowballSyncPayload>) => void;
    removeSnowball: (ownerPeerId: string) => void;
}

const sameSnowball = (prev: SnowballSyncPayload | undefined, payload: SnowballSyncPayload) => (
    prev?.snowballId === payload.snowballId &&
    prev.ownerPeerId === payload.ownerPeerId &&
    prev.radius === payload.radius &&
    prev.bonusScore === payload.bonusScore &&
    prev.totalScore === payload.totalScore &&
    prev.isInvulnerable === payload.isInvulnerable &&
    sameVec3(prev.position, payload.position) &&
    sameQuat(prev.rotation, payload.rotation)
);

// Store holding remote (other players') snowball sync payloads received over the network
export const useRemoteSnowballStore = create<RemoteSnowballStore>((set) => ({
    snowballs: {},

    // Applies an incoming network payload; bails out early (returns same state) if
    // nothing actually changed, to avoid unnecessary re-renders of consumers
    updateSnowball: (payload) =>
        set((state) => {
            const prev = state.snowballs[payload.ownerPeerId];
            if (sameSnowball(prev, payload)) {
                return state;
            }

            return {
                snowballs: { ...state.snowballs, [payload.ownerPeerId]: payload },
            };
        }),

    updateSnowballs: (payloads) =>
        set((state) => {
            let next = state.snowballs;
            payloads.forEach((payload) => {
                if (sameSnowball(next[payload.ownerPeerId], payload)) return;
                if (next === state.snowballs) next = { ...state.snowballs };
                next[payload.ownerPeerId] = payload;
            });
            return next === state.snowballs ? state : { snowballs: next };
        }),

    // Drops a peer's snowball entry, e.g. when that peer disconnects
    removeSnowball: (ownerPeerId) =>
        set((state) => {
            const { [ownerPeerId]: _, ...rest } = state.snowballs;
            return { snowballs: rest };
        }),
}));
