import { snowballSettings } from './constants';

export const INITIAL_SNOWBALL_SCORE = snowballSettings.initialRadius * 100;
export const REFERENCE_SNOWBALL_SCORE = snowballSettings.maxRadius * 100;

const SCORE_CURVE_STRENGTH = 3;
const SCORE_CURVE_EXPONENT = 0.65;
const RADIUS_RANGE = snowballSettings.maxRadius - snowballSettings.initialRadius;
const SCORE_RANGE = REFERENCE_SNOWBALL_SCORE - INITIAL_SNOWBALL_SCORE;
const SCORE_CURVE_RANGE = Math.pow(1 + SCORE_CURVE_STRENGTH, SCORE_CURVE_EXPONENT) - 1;

export function calculateSnowballScoreValue(radius: number): number {
    const safeRadius = Math.max(
        snowballSettings.initialRadius,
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
        INITIAL_SNOWBALL_SCORE,
        Number.isFinite(score) ? score : INITIAL_SNOWBALL_SCORE,
    );
    const normalizedScore = (safeScore - INITIAL_SNOWBALL_SCORE) / SCORE_RANGE;
    const normalizedRadius = (
        Math.pow(1 + normalizedScore * SCORE_CURVE_RANGE, 1 / SCORE_CURVE_EXPONENT) - 1
    ) / SCORE_CURVE_STRENGTH;

    return snowballSettings.initialRadius + RADIUS_RANGE * normalizedRadius;
}
