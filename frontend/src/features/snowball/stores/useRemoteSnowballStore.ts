import { create } from 'zustand';
import type { SnowballSyncPayload } from '@/features/network/types';

// ownerPeerId를 키로 사용 (1플레이어 = 1눈덩이)
type RemoteSnowballs = Record<string, SnowballSyncPayload>;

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
                prev.radius === payload.radius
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
