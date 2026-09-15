import { create } from "zustand";

interface ThrowableInputState {
  throwHeld: boolean;
  throwPressSeq: number;
  throwReleaseSeq: number;
  pressThrow: () => void;
  releaseThrow: () => void;
  reset: () => void;
}

export const useThrowableInputStore = create<ThrowableInputState>((set) => ({
  throwHeld: false,
  throwPressSeq: 0,
  throwReleaseSeq: 0,
  pressThrow: () => set((state) => ({
    throwHeld: true,
    throwPressSeq: state.throwPressSeq + 1,
  })),
  releaseThrow: () => set((state) => (
    state.throwHeld
      ? { throwHeld: false, throwReleaseSeq: state.throwReleaseSeq + 1 }
      : state
  )),
  reset: () => set({ throwHeld: false, throwPressSeq: 0, throwReleaseSeq: 0 }),
}));
