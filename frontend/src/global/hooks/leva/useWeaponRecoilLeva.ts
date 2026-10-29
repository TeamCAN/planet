import { useControls } from "leva";
import { updateWeaponRecoilSettings, WEAPON_DEFS } from "@/features/weapon/weaponDefs";

export function useWeaponRecoilLeva() {
  useControls("Weapon Recoil", () => ({
    riflePitch: {
      label: "Rifle Pitch",
      value: WEAPON_DEFS.RIFLE.recoilPitch,
      min: 0,
      max: 0.08,
      step: 0.0001,
      onChange: (value) => updateWeaponRecoilSettings("RIFLE", { recoilPitch: value }),
    },
    rifleYaw: {
      label: "Rifle Yaw",
      value: WEAPON_DEFS.RIFLE.recoilYaw,
      min: 0,
      max: 0.08,
      step: 0.0001,
      onChange: (value) => updateWeaponRecoilSettings("RIFLE", { recoilYaw: value }),
    },
    rifleRecovery: {
      label: "Rifle Recovery",
      value: WEAPON_DEFS.RIFLE.recoilRecovery,
      min: 1,
      max: 40,
      step: 0.5,
      onChange: (value) => updateWeaponRecoilSettings("RIFLE", { recoilRecovery: value }),
    },
    pistolPitch: {
      label: "Pistol Pitch",
      value: WEAPON_DEFS.PISTOL.recoilPitch,
      min: 0,
      max: 0.12,
      step: 0.0001,
      onChange: (value) => updateWeaponRecoilSettings("PISTOL", { recoilPitch: value }),
    },
    pistolYaw: {
      label: "Pistol Yaw",
      value: WEAPON_DEFS.PISTOL.recoilYaw,
      min: 0,
      max: 0.12,
      step: 0.0001,
      onChange: (value) => updateWeaponRecoilSettings("PISTOL", { recoilYaw: value }),
    },
    pistolRecovery: {
      label: "Pistol Recovery",
      value: WEAPON_DEFS.PISTOL.recoilRecovery,
      min: 1,
      max: 40,
      step: 0.5,
      onChange: (value) => updateWeaponRecoilSettings("PISTOL", { recoilRecovery: value }),
    },
  }));
}
