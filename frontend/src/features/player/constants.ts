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
  aimSpeedMultiplier: 0.75,
  fireFacingHoldMs: 450, // 사격 후 몸이 카메라 방향을 유지하는 시간
  aimTurnLerpFactor: 18, // 조준 시 몸이 카메라 방향으로 돌아가는 속도
  proneVisualScale: { x: 1.35, y: 0.45, z: 1.35 },
  proneVisualYOffset: -0.28,
  // Keep the standing capsule 2 units tall while widening it to the 1.4-unit body mesh.
  standingCollider: { halfHeight: 0.3, radius: 0.7 },
  proneCollider: { halfHeight: 0.02, radius: 0.7 },
  colliderFriction: 1.2,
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
    maxSlopeClimbAngle: Math.PI * (50 / 180),
    minSlopeSlideAngle: Math.PI * (55 / 180),
    autoStep: {
      maxHeight: 0.5,
      minWidth: 0.2,
      includeDynamicBodies: true,
    },
    snapToGround: 0.5,
  },
};
