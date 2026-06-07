export interface PlayerState {
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number; w: number };
}

export interface GameProgress {
  playTime: number;
  lastPlayedAt: number;
}

export interface GameSaveData {
  playerState: PlayerState;
  progress: GameProgress;
  savedAt: number;
}
