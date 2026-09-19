import { snowballSettings } from "@/features/snowball/constants";

/**
 * 공격에 성공했을 때 피격자의 현재 눈덩이 크기를 기준으로 대미지를 계산한다.
 *
 * @param targetRadius 피격자 눈덩이의 충돌 직전 반지름
 */
export function calcRemoteHitDamage(targetRadius: number): number {
    return Math.max(0, targetRadius) * snowballSettings.targetDamageRatio;
}
