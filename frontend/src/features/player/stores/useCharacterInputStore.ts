import { create } from "zustand";
import { type CharacterInputState } from "@/features/player/types";

export const useCharacterInputStore = create<CharacterInputState>((set) => ({
  forward: false,
  backward: false,
  left: false,
  right: false,
  shift: false,
  setInputs: (inputs) => set((state) => ({ ...state, ...inputs })),
}));