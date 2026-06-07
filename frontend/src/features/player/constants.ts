export const playerSettings = {
  movementSpeed: 20,
  maxMovementSpeed: 100,
  turnSpeed: 2.0,
  turnAcceleration: 3.5,
  turnDeceleration: 8.0,
  gravity: -30,

  dash: {
    duration: 1.5,
    speedMultiplier: 1.8,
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
