export interface CharacterInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;

  setInputs: (inputs: Partial<Omit<CharacterInputState, 'setInputs'>>) => void;
}