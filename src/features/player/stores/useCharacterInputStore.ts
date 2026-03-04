import { create } from "zustand";

export interface CharacterInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;

  setInputs: (inputs: Partial<Omit<CharacterInputState, 'setInputs'>>) => void;
}

export const useCharacterInputStore = create<CharacterInputState>((set) => ({
  forward: false,
  backward: false,
  left: false,
  right: false,

  setInputs: (inputs) => set((state) => ({ ...state, ...inputs })),
}));