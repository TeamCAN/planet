import { create } from 'zustand';
import type { SnowballSyncPayload } from '@/features/network/types';

// ownerPeerId를 키로 사용 (1플레이어 = 1눈덩이)
type RemoteSnowballs = Record<string, SnowballSyncPayload>;

const sameVec3 = (
    a?: { x: number; y: number; z: number },
    b?: { x: number; y: number; z: number },
) => (
    a?.x === b?.x &&
    a?.y === b?.y &&
    a?.z === b?.z
);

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
    removeSnowball: (ownerPeerId: string) => void;
}

export const useRemoteSnowballStore = create<RemoteSnowballStore>((set) => ({
    snowballs: {},

    updateSnowball: (payload) =>
        set((state) => {
            const prev = state.snowballs[payload.ownerPeerId];
            if (
                prev?.snowballId === payload.snowballId &&
                prev.ownerPeerId === payload.ownerPeerId &&
                prev.radius === payload.radius &&
                sameVec3(prev.position, payload.position) &&
                sameQuat(prev.rotation, payload.rotation)
            ) {
                return state;
            }

            return {
                snowballs: { ...state.snowballs, [payload.ownerPeerId]: payload },
            };
        }),

    removeSnowball: (ownerPeerId) =>
        set((state) => {
            const { [ownerPeerId]: _, ...rest } = state.snowballs;
            return { snowballs: rest };
        }),
}));
