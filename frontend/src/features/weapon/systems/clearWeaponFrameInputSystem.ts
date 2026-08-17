import type { World } from "koota";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { WeaponRef } from "@/core/traits/WeaponRef";

export function clearWeaponFrameInputSystem(world: World) {
  world.query(IsPlayer, WeaponRef).updateEach(([, weapon]) => {
    weapon.triggerPressedThisFrame = false;
    weapon.reloadPressedThisFrame = false;
    weapon.switchWeaponRequested = null;
  });
}
