const predictedAt = new Map<string, number>();
const lastKnockbackAt = new Map<string, number>();

export function canPredictKnockback(peerId: string): boolean {
    return Date.now() - (lastKnockbackAt.get(peerId) ?? -Infinity) >= 700;
}

export function markPredictedKnockback(peerId: string) {
    const now = Date.now();
    predictedAt.set(peerId, now);
    lastKnockbackAt.set(peerId, now);
}

export function markConfirmedKnockback(peerId: string) {
    lastKnockbackAt.set(peerId, Date.now());
}

export function consumePredictedKnockback(peerId: string): boolean {
    const time = predictedAt.get(peerId);
    if (time === undefined) return false;
    predictedAt.delete(peerId);
    return Date.now() - time < 700;
}
