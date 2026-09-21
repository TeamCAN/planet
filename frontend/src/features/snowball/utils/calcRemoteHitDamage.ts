import { snowballSettings } from "@/features/snowball/constants";

/**
 * 공격에 성공했을 때 피격자의 현재 눈덩이 점수를 기준으로 대미지를 계산
 *
 * @param targetScore 피격자 눈덩이의 충돌 직전 점수
 */
export function calcRemoteHitDamage(targetScore: number): number {
    return Math.max(0, targetScore) * snowballSettings.targetDamageRatio;
}

export function calcImpactHillDropScore(actualDamage: number): number {
    return Math.max(0, actualDamage) * snowballSettings.impactHillDropRatio;
}
