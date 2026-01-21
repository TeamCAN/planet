import { type CharacterInputState } from "@/features/player/types";
import { create } from "zustand";

export const useCharacterInputStore = create<CharacterInputState>((set) => ({
  forward: false,
  backward: false,
  left: false,
  right: false,

  setInputs: (inputs) => set((state) => ({ ...state, ...inputs })),
}));