import type { World } from "koota";
import { progressionBlocksInput } from '@/features/progression/progressionInput';
import { IsPlayer } from "@/core/traits/IsPlayer";
import { WeaponRef } from "@/core/traits/WeaponRef";
import { useWeaponInputStore } from "@/features/weapon/stores/useWeaponInputStore";

export function updateWeaponInputSystem(world: World) {
  const input = useWeaponInputStore.getState();

  world.query(IsPlayer, WeaponRef).updateEach(([, weapon]) => {
    weapon.triggerHeld = input.triggerHeld;
    weapon.aimHeld = input.aimHeld;
    weapon.isAiming = input.aimHeld;
    weapon.triggerPressedThisFrame = input.triggerPressSeq !== weapon.lastConsumedTriggerSeq;
    weapon.reloadPressedThisFrame = input.reloadPressSeq !== weapon.lastConsumedReloadSeq;
    weapon.switchWeaponRequested =
      input.switchWeaponRequestSeq !== weapon.lastConsumedSwitchSeq
        ? input.switchWeaponRequestId
        : null;

    weapon.lastConsumedTriggerSeq = input.triggerPressSeq;
    weapon.lastConsumedReloadSeq = input.reloadPressSeq;
    weapon.lastConsumedSwitchSeq = input.switchWeaponRequestSeq;
    if (progressionBlocksInput()) {
      weapon.triggerHeld = false; weapon.aimHeld = false; weapon.isAiming = false;
      weapon.triggerPressedThisFrame = false; weapon.reloadPressedThisFrame = false; weapon.switchWeaponRequested = null;
    }
  });
}
