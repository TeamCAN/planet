import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { snowballSettings } from '../constants';

/**
 * 서버가 확정해 방 전체에 브로드캐스트한 눈덩이 피격으로 만든 (가격자 → 피격자) 쿨다운 표.
 *
 * 서버의 공격자별 무적(SNOWBALL_ATTACKER_HIT_COOLDOWN_MS)을 로컬에서 그대로 재현한다.
 * 공격자별 무적은 보는 사람마다 사실이 다르다 — A는 B에게는 무적인데 C에게는 아니다.
 * 그래서 전역 깜빡임 하나로는 표현할 수 없고, 이 표로 보는 사람 기준 표시를 따로 그린다.
 * 확정 피격은 모든 클라이언트가 받으므로 네트워크 추가 없이 모두가 같은 표를 갖는다.
 */
interface HitCooldownState {
    // `${attackerId}>${targetId}` → 만료 시각(Date.now() 기준 ms)
    until: Record<string, number>;
    recordConfirmedHit: (attackerId: string, targetId: string, now?: number) => void;
    reset: () => void;
}

const keyOf = (attackerId: string, targetId: string) => `${attackerId}>${targetId}`;

export const useHitCooldownStore = create<HitCooldownState>((set) => ({
    until: {},
    recordConfirmedHit: (attackerId, targetId, now = Date.now()) => {
        if (!attackerId || !targetId) return;
        set((state) => {
            const next: Record<string, number> = {};
            for (const [key, expiresAt] of Object.entries(state.until)) {
                if (expiresAt > now) next[key] = expiresAt;
            }
            next[keyOf(attackerId, targetId)] = now + snowballSettings.attackerHitCooldown * 1000;
            return { until: next };
        });
    },
    reset: () => set({ until: {} }),
}));

export function getHitCooldownRemainingMs(attackerId: string, targetId: string, now = Date.now()): number {
    if (!attackerId || !targetId) return 0;
    const expiresAt = useHitCooldownStore.getState().until[keyOf(attackerId, targetId)] ?? 0;
    return Math.max(0, expiresAt - now);
}

/**
 * 남은 쿨다운(ms)을 구독한다. 쿨다운이 걸려 있는 동안만 tickMs 간격으로 다시 그린다.
 * tickMs를 생략하면 카운트다운 없이 걸림/풀림 전환 시점에만 다시 그린다.
 */
export function useHitCooldownRemaining(attackerId: string, targetId: string, tickMs?: number): number {
    const expiresAt = useHitCooldownStore((state) => state.until[keyOf(attackerId, targetId)] ?? 0);
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        const remaining = expiresAt - Date.now();
        if (remaining <= 0) return;
        const refresh = () => setNow(Date.now());
        if (tickMs) {
            const timer = window.setInterval(refresh, tickMs);
            const stop = window.setTimeout(() => window.clearInterval(timer), remaining + tickMs);
            return () => { window.clearInterval(timer); window.clearTimeout(stop); };
        }
        const timer = window.setTimeout(refresh, remaining + 16);
        return () => window.clearTimeout(timer);
    }, [expiresAt, tickMs]);

    // now는 마지막 틱 시각이라 새 피격 직후 한 틱 동안은 오래됐을 수 있다. 그 틈에 남은 시간이
    // 쿨다운보다 크게 보이지 않도록 자른다(피격 직후면 어차피 쿨다운 전체가 남아 있다).
    return Math.min(snowballSettings.attackerHitCooldown * 1000, Math.max(0, expiresAt - now));
}
