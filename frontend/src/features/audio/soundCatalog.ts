export const soundCatalog = {
  // Put your audio in public/assets/audio/sfx/ and set its URL here to enable it.
  playerHit: { url: "", category: "sfx" },
  frozen: { url: "/assets/audio/ambient/frozen.mp3", category: "music" },
  snowballThrow: { url: "/assets/audio/sfx/snowball-throw.mp3", category: "sfx" },
  snowballHit: { url: "/assets/audio/sfx/snowball-hit.mp3", category: "sfx" },
  snowballRoll: { url: "/assets/audio/sfx/snowball-roll.mp3", category: "sfx" },
  itemGet: { url: "/assets/audio/sfx/item-get.mp3", category: "sfx" },
  weaponFire: { url: "/assets/audio/sfx/weapon-fire.mp3", category: "sfx" },
  planetEntry: { url: "/assets/audio/sfx/planet-entry.mp3", category: "sfx" },
  dashBoost: { url: "/assets/audio/sfx/booster.ogg", category: "sfx" },
  jump: { url: "/assets/audio/sfx/jump.mp3", category: "sfx" },
  uiClick: { url: "/assets/audio/sfx/click.flac", category: "sfx" },
  leftSound: { url: "/assets/audio/sfx/left-sound.mp3", category: "sfx" },
  rightSound: { url: "/assets/audio/sfx/right-sound.mp3", category: "sfx" },
  waterSplash: { url: "/assets/audio/sfx/water-splash.mp3", category: "sfx" },
  weaponImpactSurface: { url: "/assets/audio/sfx/weapon-impact-surface.mp3", category: "sfx" },
  weaponHitConfirm: { url: "/assets/audio/sfx/weapon-hit-confirm.mp3", category: "sfx" },
  weaponHitHeavy: { url: "/assets/audio/sfx/weapon-hit-heavy.mp3", category: "sfx" },
  waterAmbient: { url: "/assets/audio/ambient/water-ambient.mp3", category: "music" },
} as const;

export type SoundName = keyof typeof soundCatalog;
