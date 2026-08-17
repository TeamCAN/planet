import { useFrame } from "@react-three/fiber";
import { useWorld } from "koota/react";
import { clearWeaponFrameInputSystem } from "@/features/weapon/systems/clearWeaponFrameInputSystem";
import { syncWeaponHudSystem } from "@/features/weapon/systems/syncWeaponHudSystem";
import { updateReloadSystem } from "@/features/weapon/systems/updateReloadSystem";
import { updateWeaponInputSystem } from "@/features/weapon/systems/updateWeaponInputSystem";
import { updateWeaponSwitchSystem } from "@/features/weapon/systems/updateWeaponSwitchSystem";
import { useWeaponInputListener } from "@/features/weapon/hooks/useWeaponInputListener";

export default function WeaponGameplayTick() {
  const world = useWorld();

  useWeaponInputListener();

  useFrame(() => {
    updateWeaponInputSystem(world);
    updateWeaponSwitchSystem(world);
    updateReloadSystem(world);
    clearWeaponFrameInputSystem(world);
    syncWeaponHudSystem(world);
  }, -2);

  return null;
}
