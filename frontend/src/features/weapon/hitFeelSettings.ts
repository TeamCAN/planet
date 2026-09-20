import type { WeaponId } from "@/features/weapon/weaponDefs";

export interface HitFeelWeaponSettings {
  knockbackMultiplier: number;
  hitStopMs: number;
  reactMs: number;
  impactMs: number;
  decalMs: number;
  shakeIntensity: number;
  shakeMs: number;
  fovPunch: number;
  fovRecovery: number;
}

export const HIT_FEEL_DECAL_LIMIT = 40;

const DEFAULT_HIT_FEEL_SETTINGS: Record<WeaponId, HitFeelWeaponSettings> = {
  RIFLE: {
    knockbackMultiplier: 3,
    hitStopMs: 65,
    reactMs: 140,
    impactMs: 550,
    decalMs: 1800,
    shakeIntensity: 0.018,
    shakeMs: 90,
    fovPunch: 1.5,
    fovRecovery: 18,
  },
  PISTOL: {
    knockbackMultiplier: 3,
    hitStopMs: 95,
    reactMs: 180,
    impactMs: 600,
    decalMs: 1800,
    shakeIntensity: 0.032,
    shakeMs: 120,
    fovPunch: 2.5,
    fovRecovery: 16,
  },
  GRENADE: {
    knockbackMultiplier: 1,
    hitStopMs: 0,
    reactMs: 0,
    impactMs: 550,
    decalMs: 1800,
    shakeIntensity: 0,
    shakeMs: 0,
    fovPunch: 0,
    fovRecovery: 18,
  },
};

let hitFeelSettings = { ...DEFAULT_HIT_FEEL_SETTINGS };

export function getHitFeelSettings(weaponId: WeaponId): HitFeelWeaponSettings {
  return hitFeelSettings[weaponId];
}

export function updateHitFeelSettings(weaponId: WeaponId, settings: Partial<HitFeelWeaponSettings>) {
  hitFeelSettings = {
    ...hitFeelSettings,
    [weaponId]: {
      ...hitFeelSettings[weaponId],
      ...settings,
    },
  };
}

export function getDefaultHitFeelSettings(weaponId: WeaponId): HitFeelWeaponSettings {
  return DEFAULT_HIT_FEEL_SETTINGS[weaponId];
}
