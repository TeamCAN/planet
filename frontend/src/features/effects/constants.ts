// 감속 눈보라와 충돌 파편 효과 설정
export const playerMovementVFXSettings = {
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

// 큰 눈덩이에 나무/돌이 부서질 때의 파편 효과 설정 (눈가루 + 파편 두 레이어)
export const obstacleBreakVFXSettings = {
  // 이 거리보다 먼 곳(주로 원격 플레이어)에서 부서진 장애물은 효과를 생략
  maxVisibleDistance: 180,
  gravity: 9, // 행성 중심 방향 가속도
  parkedY: -9999,
  // 장애물 경계 반지름에 곱해 스폰 범위와 튀는 속도를 키운다 (값은 min~max로 제한)
  radiusScaleRange: [0.8, 3] as [number, number],
  snow: {
    maxParticles: 480,
    burstCount: 120,
    size: 0.7,
    color: "#ffffff",
    opacity: 0.95,
    lifetime: [0.7, 1.4] as [number, number],
    speed: [3, 8] as [number, number],
    upBias: [0.4, 1.4] as [number, number],
  },
  debris: {
    maxParticles: 240,
    burstCount: 50,
    size: 0.55,
    color: "#6f604f",
    opacity: 1,
    lifetime: [0.9, 1.6] as [number, number],
    speed: [4, 10] as [number, number],
    upBias: [0.6, 1.8] as [number, number],
  },
};
