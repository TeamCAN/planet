import type { World } from "koota";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { WeaponRef } from "@/core/traits/WeaponRef";
import { useProgressionStore } from "@/features/progression/useProgressionStore";
import { getMagazineSize, INFINITE_RESERVE_AMMO } from "@/features/weapon/weaponAmmo";
import { getSecondaryWeaponDef, getSecondaryWeaponId, setSecondaryWeaponId } from "@/features/weapon/weaponDefs";

// 서버가 정한 보조무기가 바뀌면(종결 증강 획득, 사망 초기화) 새 무기의 탄창으로 갈아 끼운다.
export function syncSecondaryWeaponSystem(world: World) {
  const next = useProgressionStore.getState().snapshot.stats.secondaryWeapon;
  if (next === getSecondaryWeaponId()) return;
  setSecondaryWeaponId(next);

  world.query(IsPlayer, WeaponRef).updateEach(([, weapon]) => {
    weapon.ammoByWeaponId.PISTOL = { magazineAmmo: getMagazineSize(getSecondaryWeaponDef(), useProgressionStore.getState().snapshot.stats.magazineSizeMultiplier), reserveAmmo: INFINITE_RESERVE_AMMO };
    weapon.secondaryHeat = 0;
    weapon.secondaryOverheated = false;
    if (weapon.currentWeaponId !== "PISTOL") return;
    weapon.isReloading = false;
    weapon.fireCooldownUntil = performance.now();
  });
}
