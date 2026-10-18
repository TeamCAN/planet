import type { UserSettings } from "@/features/accounts/settings/types";

export const defaultSettings: UserSettings = {
  graphics: {
    antialiasing: true,
    shadowQuality: "high",
    renderDistance: 1000,
  },
  controls: {
    mouseSensitivity: 0.002,
    invertY: false,
    movementSpeed: 20,
  },
  audio: {
    masterVolume: 0.0,
    sfxVolume: 1.0,
    musicVolume: 0.5,
  },
  updatedAt: 0,
};
