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
    minCollisionDamageSpeed: 5,
    groundProbeUp: 4,
    groundProbeDepth: 50,
    groundSnapBase: 0.75,
    airGravity: 30,
    // impactRadius(공격자 반지름)에 따른 대미지 가중치. log1p(radius)에 곱해지므로 반지름이
    // 커질수록 대미지 증가폭이 점점 완만해진다(선형이 아님) — 튜닝 가능
    remoteHitSizeScale: 1.5,
    // impactSpeed(공격자 접근 속도, world unit/s)에 따른 추가 대미지 가중치. 빠르게 돌진해서
    // 부딪힐수록 유효타가 되도록 — 공격자는 대쉬로 무적이라 리스크가 적은 반면, 피격자 입장에서는
    // 빠른 돌진일수록 더 아파야 공격자/피격자 역할이 체감상 구분된다 — 튜닝 가능
    remoteHitSpeedScale: 0.05,
    // 공격자가 실제로 대쉬 중이었다고 네트워크로 보고된 경우(SnowballSyncPayload.isDashing)
    // 최종 대미지에 곱하는 배율(<1 = 감소).
    // 대쉬는 이미 공격자 자기 피해가 없는 데다 속도 보너스로 대미지가 커지기 쉬우므로,
    // 대쉬가 "안전하면서 가장 강력한" 선택이 되지 않도록 추가로 낮춰준다 — 튜닝 가능
    dashAttackDamageMultiplier: 0.6,
    remoteHitKnockbackDistance: 2.0, // 피격 시 뒤로 밀려나는 거리 — 튜닝 가능
    // 공격자가 대쉬 중이었다고 보고된 경우 remoteHitKnockbackDistance에 곱하는 배율(>1 = 강화).
    // 대쉬는 데미지는 낮춰뒀지만(dashAttackDamageMultiplier), 대신 "부딪히면 세게 튕겨나간다"는
    // 체감을 살리기 위해 넉백은 오히려 더 강하게 — 튜닝 가능
    dashKnockbackMultiplier: 2.5,
}
