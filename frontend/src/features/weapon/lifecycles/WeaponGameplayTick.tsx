import { useFrame, useThree } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { useWorld } from "koota/react";
import { clearWeaponFrameInputSystem } from "@/features/weapon/systems/clearWeaponFrameInputSystem";
import { processHitscanFeedback } from "@/features/weapon/systems/processHitscanFeedback";
import { syncWeaponHudSystem } from "@/features/weapon/systems/syncWeaponHudSystem";
import { updateHitscanFireSystem } from "@/features/weapon/systems/updateHitscanFireSystem";
import { updateReloadSystem } from "@/features/weapon/systems/updateReloadSystem";
import { updateWeaponInputSystem } from "@/features/weapon/systems/updateWeaponInputSystem";
import { updateWeaponSwitchSystem } from "@/features/weapon/systems/updateWeaponSwitchSystem";
import { useWeaponInputListener } from "@/features/weapon/hooks/useWeaponInputListener";

export default function WeaponGameplayTick() {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();
  const camera = useThree(state => state.camera);

  useWeaponInputListener();

  useFrame(() => {
    updateWeaponInputSystem(world);
    updateWeaponSwitchSystem(world);
    updateReloadSystem(world);
    updateHitscanFireSystem(world, rapierWorld, camera);
    processHitscanFeedback(world);
    clearWeaponFrameInputSystem(world);
    syncWeaponHudSystem(world);
  }, -2);

  return null;
}
