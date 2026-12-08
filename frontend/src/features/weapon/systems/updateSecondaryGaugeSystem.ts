import type { World } from "koota";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { WeaponRef } from "@/core/traits/WeaponRef";
import { useProgressionStore } from "@/features/progression/useProgressionStore";
import { getSecondaryWeaponDef } from "@/features/weapon/weaponDefs";
import { getMagazineSize } from '@/features/weapon/weaponAmmo';

export const SECONDARY_GAUGE = {
  // 레이저: 쏘기를 멈추고 이 시간이 지나면 초당 이만큼 에너지가 찬다(가득 100).
  energyRegenDelayMs: 600,
  energyRegenPerSecond: 30,
  // 개틀링: 한 발마다 오르는 과열도. 63발(초당 18발 기준 약 3.5초)이면 과열되어, 탄창 150발을 한 번에 비울 수 없다.
  heatPerShot: 0.016,
  heatCoolDelayMs: 350,
  heatCoolPerSecond: 0.4,
  // 과열되면 이 수치까지 식어야 다시 쏠 수 있다.
  heatResumeAt: 0.35,
} as const;

// 보조무기 게이지는 무기를 들고 있지 않아도 회복된다.
export function updateSecondaryGaugeSystem(world: World, delta: number) {
  const def = getSecondaryWeaponDef();
  if (def.gauge === "none") return;
  const now = performance.now();

  world.query(IsPlayer, WeaponRef).updateEach(([, weapon]) => {
    const idleMs = now - weapon.secondaryFiredAt;
    if (def.gauge === "energy") {
      if (idleMs < SECONDARY_GAUGE.energyRegenDelayMs) return;
      const ammo = weapon.ammoByWeaponId.PISTOL;
      // 무기 전용 강화와 장전 증강이 충전 속도를 올린다.
      const regen = SECONDARY_GAUGE.energyRegenPerSecond * useProgressionStore.getState().snapshot.stats.energyRegenMultiplier;
      const capacity = getMagazineSize(def, useProgressionStore.getState().snapshot.stats.magazineSizeMultiplier);
      ammo.magazineAmmo = Math.min(capacity, ammo.magazineAmmo + regen * delta);
      return;
    }
    if (idleMs < SECONDARY_GAUGE.heatCoolDelayMs && !weapon.secondaryOverheated) return;
    weapon.secondaryHeat = Math.max(0, weapon.secondaryHeat - SECONDARY_GAUGE.heatCoolPerSecond * delta);
    if (weapon.secondaryHeat <= SECONDARY_GAUGE.heatResumeAt) weapon.secondaryOverheated = false;
  });
}
