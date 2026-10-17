import { create } from 'zustand';
import { snowballSettings } from '@/features/snowball/constants';

// 큰 눈덩이에 부서진 소형 장애물(나무/돌)의 배치 id → 재생성 예정 시각(ms)
interface BrokenObstacleState {
  brokenUntil: Readonly<Record<string, number>>;
  breakObstacles: (ids: readonly string[], now?: number) => string[];
  restoreObstacle: (id: string) => void;
  postponeRestore: (id: string, until: number) => void;
  reset: () => void;
}

export const useBrokenObstacleStore = create<BrokenObstacleState>((set, get) => ({
  brokenUntil: {},
  // 새로 부서진 id만 반환해 호출부가 중복 전송을 피할 수 있게 한다
  breakObstacles: (ids, now = Date.now()) => {
    const current = get().brokenUntil;
    const added = ids.filter((id) => !(id in current));
    if (added.length === 0) return added;
    const restoreAt = now + snowballSettings.obstacleRespawnDelay * 1000;
    const next = { ...current };
    for (const id of added) next[id] = restoreAt;
    set({ brokenUntil: next });
    return added;
  },
  restoreObstacle: (id) => set((state) => {
    if (!(id in state.brokenUntil)) return state;
    const next = { ...state.brokenUntil };
    delete next[id];
    return { brokenUntil: next };
  }),
  postponeRestore: (id, until) => set((state) => (id in state.brokenUntil
    ? { brokenUntil: { ...state.brokenUntil, [id]: until } }
    : state)),
  reset: () => set({ brokenUntil: {} }),
}));
