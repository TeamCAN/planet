export type WeaponId = "RIFLE" | "PISTOL";

export interface WeaponAmmo {
  magazineAmmo: number;
  reserveAmmo: number;
}

export interface WeaponDefinition {
  id: WeaponId;
  label: string;
  fireMode: "auto" | "single";
  magazineSize: number;
  reloadTime: number;
}

export const WEAPON_DEFS: Record<WeaponId, WeaponDefinition> = {
  RIFLE: {
    id: "RIFLE",
    label: "Rifle",
    fireMode: "auto",
    magazineSize: 24,
    reloadTime: 1450,
  },
  PISTOL: {
    id: "PISTOL",
    label: "Pistol",
    fireMode: "single",
    magazineSize: 12,
    reloadTime: 1100,
  },
};

export function createInitialAmmoByWeaponId(): Record<WeaponId, WeaponAmmo> {
  return {
    RIFLE: { magazineAmmo: WEAPON_DEFS.RIFLE.magazineSize, reserveAmmo: Number.POSITIVE_INFINITY },
    PISTOL: { magazineAmmo: WEAPON_DEFS.PISTOL.magazineSize, reserveAmmo: Number.POSITIVE_INFINITY },
  };
}
