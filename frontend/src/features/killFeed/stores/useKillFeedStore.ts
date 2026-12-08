import { create } from 'zustand';

// 한 줄이 떠 있는 시간과 동시에 보여줄 최대 줄 수
export const KILL_FEED_ENTRY_MS = 6000;
const KILL_FEED_MAX_ENTRIES = 5;

export interface KillFeedEntry {
    id: number;
    killerId: string;
    victimId: string;
}

interface KillFeedState {
    entries: KillFeedEntry[];
    push: (killerId: string, victimId: string) => void;
    reset: () => void;
}

let nextId = 0;
const expiryTimers = new Map<number, ReturnType<typeof setTimeout>>();

/**
 * 플레이어 킬 로그. 킬러는 서버가 판정한다 — 사망 이벤트(player:damage, hp 0)에 서버가
 * Ember의 치명타 공격자 또는 Snow의 최근 확정 가격자를 killerId로 실어 방 전체에 보낸다.
 */
export const useKillFeedStore = create<KillFeedState>((set) => ({
    entries: [],
    push: (killerId, victimId) => {
        if (!killerId || !victimId) return;
        const id = ++nextId;
        set((state) => ({ entries: [...state.entries, { id, killerId, victimId }].slice(-KILL_FEED_MAX_ENTRIES) }));
        expiryTimers.set(id, setTimeout(() => {
            expiryTimers.delete(id);
            set((state) => ({ entries: state.entries.filter((entry) => entry.id !== id) }));
        }, KILL_FEED_ENTRY_MS));
    },
    reset: () => {
        expiryTimers.forEach(clearTimeout);
        expiryTimers.clear();
        set({ entries: [] });
    },
}));
