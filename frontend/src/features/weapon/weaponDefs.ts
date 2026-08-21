export type WeaponId = "RIFLE" | "PISTOL";

export const WEAPON_ORDER = ["RIFLE", "PISTOL"] as const satisfies readonly WeaponId[];

export interface WeaponAmmo {
  magazineAmmo: number;
  reserveAmmo: number;
}

export interface WeaponDefinition {
  id: WeaponId;
  label: string;
  fireMode: "auto" | "single";
  fireRate: number;
  magazineSize: number;
  reloadTime: number;
  range: number;
  recoilPitch: number;
  recoilYaw: number;
  recoilRecovery: number;
}

export interface WeaponRecoilSettings {
  recoilPitch: number;
  recoilYaw: number;
  recoilRecovery: number;
}

export const WEAPON_DEFS: Record<WeaponId, WeaponDefinition> = {
  RIFLE: {
    id: "RIFLE",
    label: "Rifle",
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
    fireMode: "single",
    fireRate: 3,
    magazineSize: 12,
    reloadTime: 1100,
    range: 1200,
    recoilPitch: 0.034,
    recoilYaw: 0.022,
    recoilRecovery: 17,
  },
};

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

function pickWeaponRecoilSettings(def: WeaponDefinition): WeaponRecoilSettings {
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
