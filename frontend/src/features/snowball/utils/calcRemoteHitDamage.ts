import { snowballSettings } from "@/features/snowball/constants";

/**
 * 질량비(ratio = 한쪽 점수 / 다른 쪽 점수)를 피해 배수로 바꾼다.
 * 점수가 유효하지 않으면 동급(1)으로 본다.
 */
export function calcMassRatioFactor(numeratorScore: number, denominatorScore: number): number {
    if (!(numeratorScore > 0) || !(denominatorScore > 0)) return 1;
    const factor = Math.pow(numeratorScore / denominatorScore, snowballSettings.massRatioExponent);
    return Math.min(snowballSettings.massRatioMaxFactor, Math.max(snowballSettings.massRatioMinFactor, factor));
}

/**
 * 공격에 성공했을 때 피격자의 현재 눈덩이 점수를 기준으로 대미지를 계산
 *
 * 역할(가격자/피격자)은 대시로 정해지고, 피해량은 질량비로 정해진다. 작은 눈덩이가 큰 눈덩이를
 * 대시로 받아도 가격자는 여전히 작은 쪽이다 — 딜이 적을 뿐이다.
 *  - 큰 쪽 → 작은 쪽: 25%, 동급: 15%, 작은 쪽 → 큰 쪽: 8%
 *
 * @param targetScore 피격자 눈덩이의 충돌 직전 점수
 * @param attackerScore 가격자 눈덩이의 점수. 모르면 동급으로 계산한다.
 */
export function calcRemoteHitDamage(targetScore: number, attackerScore?: number): number {
    const score = Math.max(0, targetScore);
    const massFactor = calcMassRatioFactor(attackerScore ?? score, score);
    return score * (snowballSettings.targetDamageFloorRatio + snowballSettings.targetDamageRatio * massFactor);
}

export function calcImpactHillDropScore(actualDamage: number): number {
    return Math.max(0, actualDamage) * snowballSettings.impactHillDropRatio;
}
