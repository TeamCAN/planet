// Tunable movement, dash, and physics-controller parameters shared by the player character controller.
export const playerSettings = {
  movementSpeed: 5,
  maxMovementSpeed: 10,
  turnSpeed: 2.0,
  gravity: -30,
  jumpVelocity: 12,
  groundProbe: { radius: 0.42, lift: 0.08, depth: 0.18 },
  sprintMultiplier: 1.6,
  proneSpeedMultiplier: 0.35,
  proneVisualScale: { x: 1.35, y: 0.45, z: 1.35 },
  proneVisualYOffset: -0.28,
  standingCollider: { halfHeight: 0.5, radius: 0.5 },
  proneCollider: { halfHeight: 0.22, radius: 0.5 },
  standUpClearancePadding: 0.03,
  weaponMuzzleOffsets: {
    standing: {
      hip: { x: 0.48, y: 1.15, z: 0.88 },
      aim: { x: 0.34, y: 1.24, z: 0.96 },
    },
    prone: {
      hip: { x: 0.46, y: 0.58, z: 0.98 },
      aim: { x: 0.32, y: 0.64, z: 1.06 },
    },
  },
  throwableMuzzleOffset: { x: 0.34, y: 1.05, z: 1.1 },

  dash: {
    duration: 1.2,
    speedMultiplier: 3.5,
    cooldown: 3.0,
  },

  controller: {
    offset: 0.01,
    maxSlopeClimbAngle: Math.PI / 4,
    minSlopeSlideAngle: Math.PI / 6,
    autoStep: {
      maxHeight: 0.5,
      minWidth: 0.2,
      includeDynamicBodies: true,
    },
    snapToGround: 0.5,
  },
};
