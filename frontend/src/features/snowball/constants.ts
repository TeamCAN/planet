// Tunable gameplay parameters shared by snowball growth, movement and combat systems
export const snowballSettings = {
    initialRadius: 0.5,
    growthFactor: 0.1, // Growth per second (radius/s)
    maxRadius: 3.0, // Used as reference for max UI/penalty progress
    pushOffset: 1.85, // Distance from player center
    energyThreshold: 2.0,
    baseDamage: 0.09,
    energyScale: 0.05,
    maxDamage: 10,
    collisionCooldown: 0.5,
    invulnerabilityDuration: 5,
    minCollisionDamageSpeed: 5,
    attackerSelfDamageRatio: 0.03,
    targetDamageRatio: 0.1,
    groundProbeUp: 4,
    groundProbeDepth: 50,
    groundSnapBase: 0.75,
    airGravity: 30,
    remoteHitKnockbackSpeed: 35, // 피격 시 접선 방향 초기 속도
    remoteHitKnockbackDistance: 2.0,
    dashKnockbackMultiplier: 2.5,
}
