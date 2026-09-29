// Tunable gameplay parameters shared by snowball growth, movement and combat systems
export const snowballSettings = {
    initialRadius: 0.5,
    growthFactor: 0.1, // Growth per second (radius/s)
    maxRadius: 3.0, // Used as reference for max UI/penalty progress
    pushOffset: 1.85, // Distance from player center
    collisionMargin: 0.15,
    energyThreshold: 2.0,
    baseDamage: 0.09,
    energyScale: 0.05,
    maxDamage: 10,
    collisionCooldown: 0.5,
    invulnerabilityDuration: 5,
    minCollisionDamageSpeed: 5,
    attackerSelfDamageRatio: 0.03, // 공격자 현재 점수 기준 자해 비율
    targetDamageRatio: 0.1, // 피격자 현재 점수 기준 피해 비율
    impactHillDropRatio: 0.5, // 실제 피해 점수 대비 impact-hill 생성 비율
    groundProbeUp: 4,
    groundProbeDepth: 50,
    groundSnapBase: 0.75,
    airGravity: 30,
    remoteHitKnockbackSpeed: 35, // 피격 시 접선 방향 초기 속도
    remoteHitKnockbackDistance: 2.0,
    dashKnockbackMultiplier: 2.5,
    obstacleBreakMinScore: 1000, // 이 점수 이상이면 부딪힌 소형 장애물(나무/돌)을 부순다
    obstacleRespawnDelay: 60, // 부서진 장애물이 다시 생길 때까지의 시간(초)
}
