export const soundCatalog = {
  wind: { url: "/assets/audio/ambient/wind.mp3", category: "music" },
  snowballThrow: { url: "/assets/audio/sfx/snowball-throw.mp3", category: "sfx" },
  snowballHit: { url: "/assets/audio/sfx/snowball-hit.mp3", category: "sfx" },
  leftSound: { url: "/assets/audio/sfx/left-sound.mp3", category: "sfx" },
  rightSound: { url: "/assets/audio/sfx/right-sound.mp3", category: "sfx" },
} as const;

export type SoundName = keyof typeof soundCatalog;
