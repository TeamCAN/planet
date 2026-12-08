// Tuning parameters for the normal (gameplay) follow camera.
export const cameraSettings = {
  lerpFactorMultiplier: 40,
  yOffset: 1,
  radiusDistanceMultiplier: 4.0,
  initialDistance: 5,
  aimDistance: 2.7,
  aimYOffset: 1.25,
  proneYOffset: 0.45,
  proneAimYOffset: 0.62,
  aimShoulderOffset: 0.95,
  aimBlendLerpFactor: 14,
  aimFov: 55,
  tpsFollowLerpFactor: 18, // TPS 카메라가 플레이어 이동을 따라오는 속도 — 작을수록 지연이 커짐
  tpsFollowSnapDistance: 3, // 이 거리 이상 벌어지면(리스폰/순간이동) 지연 없이 즉시 따라붙음
  defaultFov: 75,
  dashDistanceSpeedThreshold: 10,
  dashDistanceSpeedFullEffect: 22,
  dashMaxDistanceOffset: 4,
  dashDistanceLerpFactor: 10,
  waterSurfaceClearance: 0.5,
  hitShakeIntensity: 0.18, // 충돌(장애물/원격 플레이어) 시 카메라 흔들림 최대 크기
  hitShakeDecay: 10, // 흔들림이 가라앉는 속도 — 클수록 빨리 잦아듦
}

// Tuning parameters for the free-fly debug camera.
export const debugCameraSettings = {
  moveSpeed: 50,
  sprintMultiplier: 3,
  mouseSensitivity: 0.002,
}
