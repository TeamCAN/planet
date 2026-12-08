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
    // 피격 직후 모두에게 무적인 짧은 창. 동시타가 겹쳐 한순간에 녹는 걸 막는다.
    // 서버 SNOWBALL_GLOBAL_INVULNERABILITY_MS와 같은 값이어야 한다.
    invulnerabilityDuration: 0.75,
    // 같은 가격자에게만 무적인 시간. 대시 쿨다운(3초)과 맞춰 1:1 연타는 막고 교대타는 허용한다.
    // 서버 SNOWBALL_ATTACKER_HIT_COOLDOWN_MS와 같은 값이어야 한다.
    attackerHitCooldown: 3,
    // 균열 스택: 이 시간(초) 안에 확정된 유저 간 피격 수. threshold에 닿으면 눈덩이가 깨져 사망한다.
    // 서버 SNOWBALL_CRACK_WINDOW_MS / SNOWBALL_CRACK_THRESHOLD와 같은 값이어야 한다.
    crackStackWindow: 15,
    crackStackThreshold: 3,
    // 스택별 균열 셰이더 단계(0~1). [1스택, 2스택, 3스택]이며, threshold 스택은 맞는 순간 깨져서 보이지 않는다.
    crackStackLevels: [0.25, 0.75, 1],
    minCollisionDamageSpeed: 5,
    attackerSelfDamageRatio: 0.03, // 공격자 현재 점수 기준 자해 비율 (질량비 역수가 곱해진다)
    targetDamageRatio: 0.1, // 피격자 현재 점수 기준 피해 비율 (질량비가 곱해진다)
    targetDamageFloorRatio: 0.05, // 질량비와 무관하게 항상 들어가는 피격 피해 비율
    // 질량비(가격자 점수 / 피격자 점수)를 피해에 반영하는 방식. 점수 차가 수십 배까지 벌어져서
    // 선형이면 큰 쪽이 한 방에 끝내므로 제곱근으로 누르고, 양 끝을 잘라 눈덩이 효과를 막는다.
    massRatioExponent: 0.5,
    massRatioMinFactor: 0.3,
    massRatioMaxFactor: 2.0,
    impactHillDropRatio: 0.5, // 실제 피해 점수 대비 impact-hill 생성 비율
    groundProbeUp: 4,
    groundProbeDepth: 50,
    groundSnapBase: 0.75,
    airGravity: 30,
    remoteHitKnockbackSpeed: 35, // 피격 시 접선 방향 초기 속도
    remoteHitKnockbackDistance: 2.0,
    dashKnockbackMultiplier: 2.5,
    // 양쪽이 동시에 대시로 부딪힌 경우. 질량비가 이 배수 안쪽이면 무승부(양쪽 무피해 + 튕겨남),
    // 벗어나면 큰 쪽만 가격자가 된다. 양쪽 클라이언트가 같은 동기화 점수로 같은 결론을 낸다.
    dashClashDrawRatio: 1.25,
    dashClashKnockbackSpeed: 25,
    obstacleBreakMinScore: 1000, // 이 점수 이상이면 부딪힌 소형 장애물(나무/돌)을 부순다
    obstacleRespawnDelay: 60, // 부서진 장애물이 다시 생길 때까지의 시간(초)
}
