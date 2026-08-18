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
  },
  PISTOL: {
    id: "PISTOL",
    label: "Pistol",
    fireMode: "single",
    fireRate: 3,
    magazineSize: 12,
    reloadTime: 1100,
    range: 1200,
  },
};

export function createInitialAmmoByWeaponId(): Record<WeaponId, WeaponAmmo> {
  return {
    RIFLE: { magazineAmmo: WEAPON_DEFS.RIFLE.magazineSize, reserveAmmo: Number.POSITIVE_INFINITY },
    PISTOL: { magazineAmmo: WEAPON_DEFS.PISTOL.magazineSize, reserveAmmo: Number.POSITIVE_INFINITY },
  };
}
