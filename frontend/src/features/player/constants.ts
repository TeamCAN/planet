// Tunable movement, dash, and physics-controller parameters shared by the player character controller.
export const playerSettings = {
  movementSpeed: 5,
  maxMovementSpeed: 10,
  turnSpeed: 2.0,
  turnAcceleration: 3.5,
  turnDeceleration: 8.0,
  gravity: -30,

  dash: {
    duration: 1.5,
    speedMultiplier: 2.2,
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
