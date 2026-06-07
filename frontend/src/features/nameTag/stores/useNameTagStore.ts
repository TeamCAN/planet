import { create } from 'zustand';
import type { NameTagMeta, NameTagState, NameTagSyncPayload } from '@/features/nameTag/types';

interface NameTagStore {
    nameTags: NameTagState;
    localName: string;
    setLocalName: (name: string) => void;
    // 수신된 payload를 타임스탬프로 비교한 뒤 최신 데이터만 적용
    applySync: (payload: NameTagSyncPayload) => void;
    removeNameTag: (peerId: string) => void;
    getNameTag: (peerId: string) => NameTagMeta | undefined;
}

export const useNameTagStore = create<NameTagStore>((set, get) => ({
    nameTags: {},
    localName: 'Player',

    setLocalName: (name: string) => {
        set({ localName: name.trim() || 'Player' });
    },

    applySync: (payload: NameTagSyncPayload) => {
        set((state) => {
            const existing = state.nameTags[payload.peerId];
            // 이미 더 최신 데이터가 있으면 무시 (분산 충돌 해결)
            if (existing && existing.updatedAt >= payload.updatedAt) return state;
            return {
                nameTags: {
                    ...state.nameTags,
                    [payload.peerId]: {
                        displayName: payload.displayName,
                        updatedAt: payload.updatedAt,
                    },
                },
            };
        });
    },

    removeNameTag: (peerId: string) => {
        set((state) => {
            const { [peerId]: _, ...rest } = state.nameTags;
            return { nameTags: rest };
        });
    },

    getNameTag: (peerId: string) => get().nameTags[peerId],
}));
