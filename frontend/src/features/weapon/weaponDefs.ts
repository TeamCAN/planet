export type WeaponId = "RIFLE" | "PISTOL";

export const WEAPON_ORDER = ["RIFLE", "PISTOL"] as const satisfies readonly WeaponId[];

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
  },
} satisfies Record<WeaponId, WeaponDefinition>;

let weaponRecoilSettings: Record<WeaponId, WeaponRecoilSettings> = {
  RIFLE: pickWeaponRecoilSettings(WEAPON_DEFS.RIFLE),
  PISTOL: pickWeaponRecoilSettings(WEAPON_DEFS.PISTOL),
};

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
    RIFLE: { magazineAmmo: WEAPON_DEFS.RIFLE.magazineSize, reserveAmmo: Number.POSITIVE_INFINITY },
    PISTOL: { magazineAmmo: WEAPON_DEFS.PISTOL.magazineSize, reserveAmmo: Number.POSITIVE_INFINITY },
  };
}
