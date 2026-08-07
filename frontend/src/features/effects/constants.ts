// Tunable parameters for the player's movement-feedback VFX (accel trail, decel snow flurry, collision pop).
export const playerMovementVFXSettings = {
  accelTrail: {
    color: "#8fdcff",
    // drei's <Trail> renders at `0.1 * width` world units wide — 10 ≈ a 1-unit-wide ribbon,
    // matching the player capsule's ~1 unit diameter.
    width: 10,
    length: 4,
    decay: 1,
  },

  decelSnow: {
    maxParticles: 250,
    spawnPerFrame: 8,
    gravity: -3.5,
    // parked (dead) particles sit far below the world so they never show up as a stray dot at the origin
    parkedY: -9999,
    size: 0.5,
    color: "#ffffff",
    opacity: 1,
    minLifetime: 0.6,
    maxLifetime: 1.2,
    // local-space spawn volume, relative to the anchor (which sits at the player's center, facing movement direction)
    spawnXSpread: 0.9, // random left/right offset
    spawnY: [-0.9, -0.5] as [number, number], // near the feet
    spawnZ: [0.4, 1.0] as [number, number], // how far behind the player
    // local-space initial velocity: kicked up and backward, with some sideways scatter
    velocityXSpread: 2.5,
    velocityY: [1.0, 2.2] as [number, number],
    velocityZ: [1.0, 2.4] as [number, number],
  },

  collisionPop: {
    maxParticles: 200,
    burstCount: 60,
    gravity: -4.5,
    parkedY: -9999,
    size: 0.4,
    color: "#ffffff",
    opacity: 1,
    minLifetime: 0.4,
    maxLifetime: 0.8,
    // radial burst: speed range particles are flung outward from the impact point
    speed: [1.5, 4.5] as [number, number],
  },
};
