import { create } from 'zustand';
import type { ProgressionResult, ProgressionSnapshot } from './types';

export const initialProgression = (): ProgressionSnapshot => ({
  level: 1, experience: 0, experienceToNext: 20, pendingChoices: 0,
  upgradeRanks: {}, offer: null, revision: -1,
  stats: { maxHealth: 100, regeneration: 0, armor: 0, pickupRadius: 3.5, rifleDamage: 25,
    pistolDamage: 45, fireRateMultiplier: 1, reloadMultiplier: 1,
    moveSpeedMultiplier: 1, bodyScale: 1, blinkDistance: 0, blinkCooldownMs: 0, secondaryWeapon: 'PISTOL',
    grenadeDamage: 250, grenadeRadius: 7, maxGrenades: 2, grenades: 2,
    recoilMultiplier: 1, energyRegenMultiplier: 1, dashDistance: 0, weakPointScale: 1, pvpDamageTaken: 1, magazineSizeMultiplier: 1 },
  shieldCooldownMs: 0, shieldRemainingMs: 0, rocketJumpCooldownMs: 0,
});

interface ProgressionStore {
  snapshot: ProgressionSnapshot;
  open: boolean;
  awaiting: boolean;
  result: string;
  shieldReadyAt: number;
  shieldUntil: number;
  blinkReadyAt: number;
  rocketJumpReadyAt: number;
  // 개틀링 광폭이 끝나는 시각. 과열되는 순간 발사 시스템이 정한다.
  frenzyUntil: number;
  // 서버 스냅샷을 받은 횟수. 같은 revision으로 온 응답(거부된 요청)도 구분하기 위해 센다.
  receivedCount: number;
  apply: (result: ProgressionResult) => void;
  reset: () => void;
}
export const useProgressionStore = create<ProgressionStore>((set, get) => ({
  snapshot: initialProgression(), open: false, awaiting: false, result: 'OK', shieldReadyAt: 0, shieldUntil: 0, blinkReadyAt: 0, rocketJumpReadyAt: 0, frenzyUntil: 0, receivedCount: 0,
  apply: ({ state, result }) => {
    if (state.revision < get().snapshot.revision) return;
    // Older snapshots may omit the multiplier (or send its default). Upgrade
    // ranks are authoritative too, so those clients must still expand capstones.
    const magazineSizeMultiplier = Math.max(1,
      Number.isFinite(state.stats.magazineSizeMultiplier) ? state.stats.magazineSizeMultiplier : 1,
      1 + .2 * (state.upgradeRanks.EXTENDED_MAGAZINE ?? 0));
    // 서버가 아직 보내지 않는 능력치는 기본값으로 채운다.
    set({ snapshot: { ...state, stats: { ...initialProgression().stats, ...state.stats, magazineSizeMultiplier } }, awaiting: false, result,
      receivedCount: get().receivedCount + 1,
      shieldReadyAt: performance.now() + state.shieldCooldownMs,
      shieldUntil: performance.now() + state.shieldRemainingMs,
      rocketJumpReadyAt: performance.now() + (state.rocketJumpCooldownMs ?? 0),
      open: state.pendingChoices > 0 && get().open });
  },
  reset: () => set({ snapshot: initialProgression(), open: false, awaiting: false, result: 'OK', shieldReadyAt: 0, shieldUntil: 0, blinkReadyAt: 0, rocketJumpReadyAt: 0, frenzyUntil: 0, receivedCount: 0 }),
}));
