import { create } from 'zustand';

// Leva에서 소환/제거하는 로컬 테스트용 더미 상태. 소환할 때마다 key가 바뀌어 새로 마운트된다.
interface SnowballDummyState {
    spawned: boolean;
    spawnKey: number;
    spawnScore: number;
    spawn: (score: number) => void;
    remove: () => void;
}

export const useSnowballDummyStore = create<SnowballDummyState>((set) => ({
    spawned: false,
    spawnKey: 0,
    spawnScore: 300,
    spawn: (score) => set((state) => ({ spawned: true, spawnKey: state.spawnKey + 1, spawnScore: score })),
    remove: () => set({ spawned: false }),
}));
