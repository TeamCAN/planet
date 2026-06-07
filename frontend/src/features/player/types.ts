export interface CharacterInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  shift: boolean;

  setInputs: (inputs: Partial<Omit<CharacterInputState, 'setInputs'>>) => void;
}

export interface PlayerData {
  id: string;
  position: [number, number, number];
  rotation: [number, number, number];
}

export interface PlayerMap {
  [key: string]: PlayerData;
}