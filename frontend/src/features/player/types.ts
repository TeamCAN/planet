// Keyboard input flags for the local character, plus a setter for partial updates.
export interface CharacterInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  sprint: boolean;
  dash: boolean;
  prone: boolean;

  setInputs: (inputs: Partial<Omit<CharacterInputState, 'setInputs'>>) => void;
}

// Basic per-player position/rotation data, e.g. for network or persistence use.
export interface PlayerData {
  id: string;
  position: [number, number, number];
  rotation: [number, number, number];
}

// Lookup of PlayerData keyed by player id.
export interface PlayerMap {
  [key: string]: PlayerData;
}
