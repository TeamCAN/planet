import { THROWABLE_DEFS } from "@/features/weapon/throwableDefs";
import { INFINITE_RESERVE_AMMO } from "@/features/weapon/weaponAmmo";

export type WeaponId = "RIFLE" | "PISTOL" | "GRENADE";
export type FirearmWeaponId = "RIFLE" | "PISTOL";
export type ThrowableWeaponId = "GRENADE";

export const WEAPON_ORDER = ["RIFLE", "PISTOL", "GRENADE"] as const satisfies readonly WeaponId[];

export interface WeaponAmmo {
  magazineAmmo: number;
  reserveAmmo: number;
}

export interface WeaponDefinitionBase {
  id: WeaponId;
  label: string;
  slotType: "firearm" | "throwable";
}

export interface FirearmWeaponDefinition extends WeaponDefinitionBase {
  slotType: "firearm";
  fireMode: "auto" | "single";
  fireRate: number;
  magazineSize: number;
  reloadTime: number;
  range: number;
  recoilPitch: number;
  recoilYaw: number;
  recoilRecovery: number;
  hipSpreadDeg: number;
  adsSpreadDeg: number;
  adsRecoilMultiplier: number;
}

export interface ThrowableWeaponDefinition extends WeaponDefinitionBase {
  slotType: "throwable";
  throwSpeed: number;
  throwUpAngle: number;
  fuseTimeMs: number;
  cookMaxMs: number;
  tapThresholdMs: number;
  explosionRadius: number;
  maxDamage: number;
  minDamage: number;
  maxCarryCount: number;
  radius: number;
}

export type WeaponDefinition = FirearmWeaponDefinition | ThrowableWeaponDefinition;

export interface WeaponRecoilSettings {
  recoilPitch: number;
  recoilYaw: number;
  recoilRecovery: number;
}

export const WEAPON_DEFS = {
  RIFLE: {
    id: "RIFLE",
    label: "Rifle",
    slotType: "firearm",
    fireMode: "auto",
    fireRate: 9,
    magazineSize: 24,
    reloadTime: 1450,
    range: 900,
    recoilPitch: 0.013,
    recoilYaw: 0.014,
    recoilRecovery: 13,
    hipSpreadDeg: 1.8,
    adsSpreadDeg: 0.15,
    adsRecoilMultiplier: 0.65,
  },
  PISTOL: {
    id: "PISTOL",
    label: "Pistol",
    slotType: "firearm",
    fireMode: "single",
    fireRate: 3,
    magazineSize: 12,
    reloadTime: 1100,
    range: 1200,
    recoilPitch: 0.034,
    recoilYaw: 0.022,
    recoilRecovery: 17,
    hipSpreadDeg: 1.2,
    adsSpreadDeg: 0.1,
    adsRecoilMultiplier: 0.75,
  },
  GRENADE: {
    id: "GRENADE",
    label: THROWABLE_DEFS.FRAG_GRENADE.label,
    slotType: "throwable",
    throwSpeed: THROWABLE_DEFS.FRAG_GRENADE.throwSpeed,
    throwUpAngle: THROWABLE_DEFS.FRAG_GRENADE.throwUpAngle,
    fuseTimeMs: THROWABLE_DEFS.FRAG_GRENADE.fuseTimeMs,
    cookMaxMs: THROWABLE_DEFS.FRAG_GRENADE.cookMaxMs,
    tapThresholdMs: THROWABLE_DEFS.FRAG_GRENADE.tapThresholdMs,
    explosionRadius: THROWABLE_DEFS.FRAG_GRENADE.explosionRadius,
    maxDamage: THROWABLE_DEFS.FRAG_GRENADE.maxDamage,
    minDamage: THROWABLE_DEFS.FRAG_GRENADE.minDamage,
    maxCarryCount: THROWABLE_DEFS.FRAG_GRENADE.maxCarryCount,
    radius: THROWABLE_DEFS.FRAG_GRENADE.radius,
  },
} satisfies Record<WeaponId, WeaponDefinition>;

let weaponRecoilSettings: Record<WeaponId, WeaponRecoilSettings> = {
  RIFLE: pickWeaponRecoilSettings(WEAPON_DEFS.RIFLE),
  PISTOL: pickWeaponRecoilSettings(WEAPON_DEFS.PISTOL),
  GRENADE: { recoilPitch: 0, recoilYaw: 0, recoilRecovery: 0 },
};

export function isFirearmWeaponDefinition(def: WeaponDefinition): def is FirearmWeaponDefinition {
  return def.slotType === "firearm";
}

export function isThrowableWeaponDefinition(def: WeaponDefinition): def is ThrowableWeaponDefinition {
  return def.slotType === "throwable";
}

export function isFirearmWeaponId(weaponId: WeaponId): weaponId is FirearmWeaponId {
  return WEAPON_DEFS[weaponId].slotType === "firearm";
}

export function getWeaponRecoilSettings(weaponId: WeaponId): WeaponRecoilSettings {
  return weaponRecoilSettings[weaponId];
}

export function setWeaponRecoilSettings(weaponId: WeaponId, settings: WeaponRecoilSettings) {
  weaponRecoilSettings = {
    ...weaponRecoilSettings,
    [weaponId]: settings,
  };
}

export function updateWeaponRecoilSettings(weaponId: WeaponId, settings: Partial<WeaponRecoilSettings>) {
  weaponRecoilSettings = {
    ...weaponRecoilSettings,
    [weaponId]: {
      ...weaponRecoilSettings[weaponId],
      ...settings,
    },
  };
}

function pickWeaponRecoilSettings(def: FirearmWeaponDefinition): WeaponRecoilSettings {
  return {
    recoilPitch: def.recoilPitch,
    recoilYaw: def.recoilYaw,
    recoilRecovery: def.recoilRecovery,
  };
}

export function createInitialAmmoByWeaponId(): Record<WeaponId, WeaponAmmo> {
  return {
    RIFLE: { magazineAmmo: WEAPON_DEFS.RIFLE.magazineSize, reserveAmmo: INFINITE_RESERVE_AMMO },
    PISTOL: { magazineAmmo: WEAPON_DEFS.PISTOL.magazineSize, reserveAmmo: INFINITE_RESERVE_AMMO },
    GRENADE: { magazineAmmo: 0, reserveAmmo: 0 },
  };
}
