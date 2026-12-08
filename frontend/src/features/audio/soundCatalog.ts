export const soundCatalog = {
  // Gameplay, UI and environmental audio are effects. Reserve music for actual BGM.
  playerHit: { url: "/assets/audio/sfx/player-hit.wav", category: "sfx" },
  snowballHit: { url: "/assets/audio/sfx/snowball-hit.mp3", category: "sfx" },
  snowballRoll: { url: "/assets/audio/sfx/snowball-roll.mp3", category: "sfx" },
  itemGet: { url: "/assets/audio/sfx/item-get.mp3", category: "sfx" },
  grenadeExplosion: { url: "/assets/audio/sfx/grenade-explosion.wav", category: "sfx" },
  rocketExplosion: { url: "/assets/audio/sfx/rocket-explosion.wav", category: "sfx" },
  weaponFire: { url: "/assets/audio/sfx/weapon-fire.mp3", category: "sfx" },
  laserFire: { url: "/assets/audio/sfx/laser-fire.wav", category: "sfx" },
  katanaSwing: { url: "/assets/audio/sfx/katana-swing.wav", category: "sfx" },
  planetEntry: { url: "/assets/audio/sfx/planet-entry.mp3", category: "sfx" },
  jump: { url: "/assets/audio/sfx/jump.mp3", category: "sfx" },
  uiClick: { url: "/assets/audio/sfx/click.flac", category: "sfx" },
  leftSound: { url: "/assets/audio/sfx/left-sound.mp3", category: "sfx" },
  rightSound: { url: "/assets/audio/sfx/right-sound.mp3", category: "sfx" },
  waterAmbient: { url: "/assets/audio/ambient/water-ambient.wav", category: "sfx" },
} as const;

export type SoundName = keyof typeof soundCatalog;
