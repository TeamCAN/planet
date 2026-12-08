import { getMagazineSize } from "@/features/weapon/weaponAmmo";
import type { World } from "koota";
import { useProgressionStore } from '@/features/progression/useProgressionStore';
import { IsPlayer } from "@/core/traits/IsPlayer";
import { ThrowableRef } from "@/core/traits/ThrowableRef";
import { WeaponRef } from "@/core/traits/WeaponRef";
import { getSecondaryWeaponDef, getWeaponDef, isFirearmWeaponDefinition } from "@/features/weapon/weaponDefs";
import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";
import { getFireIntervalMs } from "@/features/weapon/systems/updateHitscanFireSystem";

export function syncWeaponHudSystem(world: World) {
  const now = performance.now();

  world.query(IsPlayer, WeaponRef).updateEach(([, weapon]) => {
    const def = getWeaponDef(weapon.currentWeaponId);
    if (!isFirearmWeaponDefinition(def)) {
      let carryCount = 0;
      world.query(IsPlayer, ThrowableRef).updateEach(([, throwable]) => {
        carryCount = throwable.carryCount;
      });

      useWeaponHudStore.getState().setSnapshot({
        weaponId: weapon.currentWeaponId,
        label: def.label,
        ammo: { kind: "throwable", carryCount, maxCarryCount: useProgressionStore.getState().snapshot.stats.maxGrenades },
        isReloading: false,
        isAiming: weapon.isAiming,
        triggerHeld: weapon.triggerHeld,
        reloadProgress: 0,
        emptyClickUntil: weapon.emptyClickUntil,
        gauge: null,
      });
      return;
    }

    const ammo = weapon.ammoByWeaponId[weapon.currentWeaponId];
    const secondary = weapon.currentWeaponId === "PISTOL" ? getSecondaryWeaponDef() : null;
    // 재장전이 없는 근접 무기는 같은 막대에 재사용까지 남은 시간을 채워 보여준다.
    let cooldownGauge: { kind: "cooldown"; value: number; locked: boolean; remainingMs: number } | null = null;
    if (secondary && secondary.dashDistance > 0) {
      const interval = getFireIntervalMs(def, true, useProgressionStore.getState().snapshot.stats);
      const remainingMs = Math.max(0, weapon.fireCooldownUntil - now);
      cooldownGauge = { kind: "cooldown", value: 1 - Math.min(1, remainingMs / interval), locked: remainingMs > 0, remainingMs };
    }
    const reloadProgress = weapon.isReloading
      ? Math.min(1, (now - weapon.reloadStartedAt) / (def.reloadTime * useProgressionStore.getState().snapshot.stats.reloadMultiplier))
      : 0;

    useWeaponHudStore.getState().setSnapshot({
      weaponId: weapon.currentWeaponId,
      label: def.label,
      ammo: {
        kind: "firearm",
        magazineAmmo: ammo.magazineAmmo,
        reserveAmmo: ammo.reserveAmmo,
        magazineSize: getMagazineSize(def, useProgressionStore.getState().snapshot.stats.magazineSizeMultiplier),
      },
      isReloading: weapon.isReloading,
      isAiming: weapon.isAiming,
      triggerHeld: weapon.triggerHeld,
      reloadProgress,
      emptyClickUntil: weapon.emptyClickUntil,
      gauge: cooldownGauge ?? (secondary?.gauge === "energy"
        ? { kind: "energy", value: ammo.magazineAmmo / getMagazineSize(def, useProgressionStore.getState().snapshot.stats.magazineSizeMultiplier), locked: false }
        : secondary?.gauge === "heat"
          ? { kind: "heat", value: weapon.secondaryHeat, locked: weapon.secondaryOverheated }
          : null),
    });
  });
}
