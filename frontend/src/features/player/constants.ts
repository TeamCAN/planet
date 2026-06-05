export const playerSettings = {
  movementSpeed: 100,
  maxMovementSpeed: 100,
  turnSpeed: 2.0,
  turnAcceleration: 3.5,
  turnDeceleration: 8.0,
  gravity: -30,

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
