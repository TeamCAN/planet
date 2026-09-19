import { snowballSettings } from './constants';

export const INITIAL_SNOWBALL_SCORE = snowballSettings.initialRadius * 100;

export function calculateSnowballScoreValue(radius: number): number {
    const effectiveTime = Math.max(
        0,
        (radius - snowballSettings.initialRadius) / snowballSettings.growthFactor,
    );
    const logRadius = snowballSettings.initialRadius
        + Math.log1p(effectiveTime) * snowballSettings.growthFactor;
    return logRadius * 100;
}

export function calculateSnowballRadius(score: number): number {
    const safeScore = Math.max(
        INITIAL_SNOWBALL_SCORE,
        Number.isFinite(score) ? score : INITIAL_SNOWBALL_SCORE,
    );
    const targetLogRadius = safeScore / 100;
    const effectiveTime = Math.expm1(
        (targetLogRadius - snowballSettings.initialRadius) / snowballSettings.growthFactor,
    );
    return snowballSettings.initialRadius + effectiveTime * snowballSettings.growthFactor;
}
