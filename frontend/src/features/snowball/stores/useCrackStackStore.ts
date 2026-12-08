import { create } from 'zustand';
import { snowballSettings } from '../constants';

/**
 * 플레이어별 균열 스택 — 최근 crackStackWindow 초 안에 서버가 확정한 유저 간 피격 시각.
 *
 * 스택 계산과 깨짐(사망)은 서버가 한다. 확정 피격은 방 전체에 브로드캐스트되므로 모든
 * 클라이언트가 이 표를 같은 내용으로 갖고, 눈덩이 균열 표시에만 쓴다. 각 피격은 창을
 * 벗어나는 순간 개별로 빠지므로 스택은 시간이 지나면 하나씩 줄어든다.
 */
interface CrackStackState {
    // playerId → 확정 피격 시각(Date.now() 기준 ms), 오래된 순
    hits: Record<string, number[]>;
    recordConfirmedHit: (targetId: string, serverStacks?: number, now?: number) => void;
    clear: (playerId: string) => void;
    reset: () => void;
}

const windowMs = () => snowballSettings.crackStackWindow * 1000;

export const useCrackStackStore = create<CrackStackState>((set) => ({
    hits: {},
    recordConfirmedHit: (targetId, serverStacks, now = Date.now()) => {
        if (!targetId) return;
        set((state) => {
            let next = [...(state.hits[targetId] ?? []).filter((at) => now - at < windowMs()), now];
            // 서버 값이 기준이다. 중간에 들어왔거나 메시지를 놓친 클라이언트도 서버 스택에 맞춘다.
            if (Number.isInteger(serverStacks) && serverStacks! > 0) {
                next = next.slice(-serverStacks!);
                while (next.length < serverStacks!) next.unshift(now);
            }
            return { hits: { ...state.hits, [targetId]: next } };
        });
    },
    clear: (playerId) => set((state) => {
        if (!state.hits[playerId]) return state;
        const { [playerId]: _removed, ...rest } = state.hits;
        return { hits: rest };
    }),
    reset: () => set({ hits: {} }),
}));

export function getCrackStacks(playerId: string, now = Date.now()): number {
    if (!playerId) return 0;
    const hits = useCrackStackStore.getState().hits[playerId];
    if (!hits) return 0;
    let count = 0;
    for (const at of hits) if (now - at < windowMs()) count++;
    return count;
}

/** 균열 정도 0~1. 스택별 값은 snowballSettings.crackStackLevels에서 정한다. */
export function getCrackLevel(playerId: string, now = Date.now()): number {
    const stacks = getCrackStacks(playerId, now);
    if (stacks <= 0) return 0;
    const levels = snowballSettings.crackStackLevels;
    return levels[Math.min(stacks, levels.length) - 1];
}
