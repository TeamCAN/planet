/** Reduce opacity where a cross-section crowds or folds back over its predecessor. */
export function cornerOpacityScale(forwardAdvance: number, centerAdvance: number): number {
    const ratio = forwardAdvance / Math.max(centerAdvance, 0.001);
    const t = Math.max(0, Math.min(1, (ratio + 0.1) / 0.95));
    return 0.25 + 0.75 * t * t * (3 - 2 * t);
}
