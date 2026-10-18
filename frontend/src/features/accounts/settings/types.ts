export interface GraphicsSettings {
  antialiasing: boolean;
  shadowQuality: "low" | "medium" | "high";
  renderDistance: number;
}

export interface ControlSettings {
  mouseSensitivity: number;
  invertY: boolean;
  movementSpeed: number;
}

export interface AudioSettings {
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
}

export interface UserSettings {
  graphics: GraphicsSettings;
  controls: ControlSettings;
  audio: AudioSettings;
  updatedAt: number;
}
