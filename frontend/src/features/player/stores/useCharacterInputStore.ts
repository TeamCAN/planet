import { create } from "zustand";
import { type CharacterInputState } from "@/features/player/types";

// Zustand store holding the current keyboard input state for the local player character.
export const useCharacterInputStore = create<CharacterInputState>((set) => ({
  forward: false,
  backward: false,
  left: false,
  right: false,
  up: false,
  down: false,
  sprint: false,
  dash: false,
  prone: false,
  setInputs: (inputs) => set((state) => ({ ...state, ...inputs })),
}));
