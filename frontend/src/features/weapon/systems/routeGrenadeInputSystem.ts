import type { World } from "koota";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { WeaponRef } from "@/core/traits/WeaponRef";
import { useThrowableInputStore } from "@/features/weapon/stores/useThrowableInputStore";

export function routeGrenadeInputSystem(world: World) {
  const throwableInput = useThrowableInputStore.getState();

  world.query(IsPlayer, WeaponRef).updateEach(([, weapon]) => {
    if (weapon.currentWeaponId !== "GRENADE") {
      throwableInput.releaseThrow();
      return;
    }

    if (weapon.triggerPressedThisFrame) throwableInput.pressThrow();
    if (!weapon.triggerHeld) throwableInput.releaseThrow();
  });
}
