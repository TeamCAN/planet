import { snowballSettings } from './constants';

// 시작·리스폰 점수. 점수의 바닥은 아니다 — 피격으로 이보다 작아질 수 있다.
export const INITIAL_SNOWBALL_SCORE = snowballSettings.initialRadius * 100;
export const REFERENCE_SNOWBALL_SCORE = snowballSettings.maxRadius * 100;
// 점수의 바닥이자 사망 임계. 피격으로 여기까지 깎이면 죽는다.
// 곡선이 50 아래로도 그대로 이어져서 반지름은 약 0.22(시작 크기의 44%)가 된다.
export const MIN_SNOWBALL_SCORE = 10;

const SCORE_CURVE_STRENGTH = 3;
const SCORE_CURVE_EXPONENT = 0.65;
const RADIUS_RANGE = snowballSettings.maxRadius - snowballSettings.initialRadius;
const SCORE_RANGE = REFERENCE_SNOWBALL_SCORE - INITIAL_SNOWBALL_SCORE;
const SCORE_CURVE_RANGE = Math.pow(1 + SCORE_CURVE_STRENGTH, SCORE_CURVE_EXPONENT) - 1;

export function calculateSnowballScoreValue(radius: number): number {
    const safeRadius = Math.max(
        MIN_SNOWBALL_RADIUS,
        Number.isFinite(radius) ? radius : snowballSettings.initialRadius,
    );
    const normalizedRadius = (safeRadius - snowballSettings.initialRadius) / RADIUS_RANGE;
    const normalizedScore = (
        Math.pow(1 + SCORE_CURVE_STRENGTH * normalizedRadius, SCORE_CURVE_EXPONENT) - 1
    ) / SCORE_CURVE_RANGE;

    return INITIAL_SNOWBALL_SCORE + SCORE_RANGE * normalizedScore;
}

export function calculateSnowballRadius(score: number): number {
    const safeScore = Math.max(
        MIN_SNOWBALL_SCORE,
        Number.isFinite(score) ? score : INITIAL_SNOWBALL_SCORE,
    );
    const normalizedScore = (safeScore - INITIAL_SNOWBALL_SCORE) / SCORE_RANGE;
    const normalizedRadius = (
        Math.pow(1 + normalizedScore * SCORE_CURVE_RANGE, 1 / SCORE_CURVE_EXPONENT) - 1
    ) / SCORE_CURVE_STRENGTH;

    return snowballSettings.initialRadius + RADIUS_RANGE * normalizedRadius;
}

// 반지름→점수 변환의 바닥. 이게 initialRadius면 50점 아래 눈덩이가 한 프레임 굴러 성장하는
// 순간 반지름이 0.5로 끌어올려져 점수가 50으로 튄다.
const MIN_SNOWBALL_RADIUS = calculateSnowballRadius(MIN_SNOWBALL_SCORE);
