import { snowballSettings } from './constants';

export function calculateSnowballScore(radius: number, bonusScore = 0): number {
    const effectiveTime = Math.max(
        0,
        (radius - snowballSettings.initialRadius) / snowballSettings.growthFactor,
    );
    const logRadius = snowballSettings.initialRadius
        + Math.log1p(effectiveTime) * snowballSettings.growthFactor;
    return Math.round(logRadius * 100 + bonusScore);
}
