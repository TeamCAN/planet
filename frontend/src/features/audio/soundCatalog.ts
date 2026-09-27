export const soundCatalog = {
  frozen: { url: "/assets/audio/ambient/frozen.mp3", category: "music" },
  snowballThrow: { url: "/assets/audio/sfx/snowball-throw.mp3", category: "sfx" },
  snowballHit: { url: "/assets/audio/sfx/snowball-hit.mp3", category: "sfx" },
  leftSound: { url: "/assets/audio/sfx/left-sound.mp3", category: "sfx" },
  rightSound: { url: "/assets/audio/sfx/right-sound.mp3", category: "sfx" },
  waterSplash: { url: "/assets/audio/sfx/water-splash.mp3", category: "sfx" },
  weaponImpactSurface: { url: "/assets/audio/sfx/weapon-impact-surface.mp3", category: "sfx" },
  weaponHitConfirm: { url: "/assets/audio/sfx/weapon-hit-confirm.mp3", category: "sfx" },
  weaponHitHeavy: { url: "/assets/audio/sfx/weapon-hit-heavy.mp3", category: "sfx" },
  waterAmbient: { url: "/assets/audio/ambient/water-ambient.mp3", category: "music" },
} as const;

export type SoundName = keyof typeof soundCatalog;
