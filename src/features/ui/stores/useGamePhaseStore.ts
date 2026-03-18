import { create } from "zustand";

export type GamePhase = "entry" | "playing";

interface GamePhaseState {
  phase: GamePhase;
  isGuest: boolean;
  enterAsGuest: () => void;
  enterAsUser: () => void;
  backToEntry: () => void;
}

export const useGamePhaseStore = create<GamePhaseState>((set) => ({
  phase: "entry",
  isGuest: false,
  enterAsGuest: () => set({ phase: "playing", isGuest: true }),
  enterAsUser: () => set({ phase: "playing", isGuest: false }),
  backToEntry: () => set({ phase: "entry", isGuest: false }),
}));
