import { snowballSettings } from "@/features/snowball/constants";

/**
 * 원격 플레이어(또는 그 시뮬레이션인 테스트 더미)에게 맞았을 때 피격자가 자기 눈덩이에 적용할
 * 대미지를 계산한다. processDefensiveHit.ts와 SnowTestScene.tsx의 더미 시뮬레이션이 반드시
 * 이 함수 하나만 공유해서 써야 한다 — 공식을 각자 따로 구현하면 판정 기준이 미세하게 어긋나서
 * "더미만 반응하고 실제 플레이어 쪽은 반응이 안 오는" 식의 버그가 재발한다.
 *
 * @param impactRadius 공격자 눈덩이의 반지름
 * @param impactSpeed 공격자의 실제 이동 속력(world unit/s) — SnowballSyncPayload.velocity로 직접
 *   전송된 값. (구버전/테스트 더미처럼 그 필드가 없는 경우에만 위치 변화로 역산한 근사값을 대신 넘긴다.)
 * @param wasDashing 공격자가 피격 직전 대쉬 중이었는지 — SnowballSyncPayload.isDashing으로 직접
 *   전송된 값이며, 더 이상 속도 임계치로 추정하지 않는다.
 */
export function calcRemoteHitDamage(impactRadius: number, impactSpeed: number, wasDashing: boolean): number {
    // 1. 크기 대미지 — 로그 스케일. 반지름이 커질수록 대미지 증가폭이 완만해져서
    //    "크기만으로 압도적 대미지"가 되는 걸 막는다 (선형이었던 이전 버전보다 영향력 완화).
    const sizeDamage = Math.log1p(Math.max(0, impactRadius)) * snowballSettings.remoteHitSizeScale;

    // 2. 속도 대미지 — 빠르게 돌진해서 부딪힐수록 유효타가 된다. 공격자는 대쉬 중이면 자기
    //    피해가 없어 리스크가 적으므로, 그 대신 피격자에게 더 아프게 들어가게 해서
    //    공격자/피격자 역할이 체감상 뚜렷이 구분되도록 한다.
    const speedDamage = Math.max(0, impactSpeed) * snowballSettings.remoteHitSpeedScale;

    let damage = snowballSettings.baseDamage + sizeDamage + speedDamage;

    // 3. 공격자가 실제로 대쉬 중이었다고 보고된 경우, 대쉬 특유의 "안전하면서도 가장 강력한"
    //    선택지가 되지 않도록 최종 대미지를 한 번 더 낮춘다.
    if (wasDashing) {
        damage *= snowballSettings.dashAttackDamageMultiplier;
    }

    return Math.min(damage, snowballSettings.maxDamage);
}
