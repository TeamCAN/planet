import { useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { useWorld } from "koota/react";
import { pendingGrenadeExplosions, pendingGrenadeThrows } from "@/features/network/networkEventQueue";
import { clearWeaponFrameInputSystem } from "@/features/weapon/systems/clearWeaponFrameInputSystem";
import { processHitscanFeedback } from "@/features/weapon/systems/processHitscanFeedback";
import { routeGrenadeInputSystem } from "@/features/weapon/systems/routeGrenadeInputSystem";
import { syncThrowableHudSystem } from "@/features/weapon/systems/syncThrowableHudSystem";
import { syncWeaponHudSystem } from "@/features/weapon/systems/syncWeaponHudSystem";
import { updateThrowableInputSystem } from "@/features/weapon/systems/updateThrowableInputSystem";
import { updateThrowableSystem } from "@/features/weapon/systems/updateThrowableSystem";
import { updateGrenadeSystem } from "@/features/weapon/systems/updateGrenadeSystem";
import { updateHitscanFireSystem } from "@/features/weapon/systems/updateHitscanFireSystem";
import { updateReloadSystem } from "@/features/weapon/systems/updateReloadSystem";
import { updateWeaponInputSystem } from "@/features/weapon/systems/updateWeaponInputSystem";
import { updateWeaponSwitchSystem } from "@/features/weapon/systems/updateWeaponSwitchSystem";
import { processRemoteWeaponFireSystem } from "@/features/weapon/systems/processRemoteWeaponFireSystem";
import { processRemoteGrenadeSystem } from "@/features/weapon/systems/processRemoteGrenadeSystem";
import { useWeaponInputListener } from "@/features/weapon/hooks/useWeaponInputListener";
import { useGrenadeFxStore } from "@/features/weapon/stores/useGrenadeFxStore";
import { useGrenadeStore } from "@/features/weapon/stores/useGrenadeStore";
import { useWeaponFxStore } from "@/features/weapon/stores/useWeaponFxStore";
import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";
import { useWeaponInputStore } from "@/features/weapon/stores/useWeaponInputStore";
import { useThrowableHudStore } from "@/features/weapon/stores/useThrowableHudStore";
import { useThrowableInputStore } from "@/features/weapon/stores/useThrowableInputStore";

export default function WeaponGameplayTick() {
  const world = useWorld();
  const { world: rapierWorld } = useRapier();
  const camera = useThree(state => state.camera);

  useWeaponInputListener();

  useEffect(() => {
    return () => {
      useWeaponInputStore.getState().reset();
      useThrowableInputStore.getState().reset();
      useWeaponHudStore.getState().reset();
      useThrowableHudStore.getState().reset();
      useGrenadeStore.getState().clear();
      useGrenadeFxStore.getState().clear();
      pendingGrenadeThrows.length = 0;
      pendingGrenadeExplosions.length = 0;
      useWeaponFxStore.getState().clear();
    };
  }, []);

  useFrame(() => {
    updateWeaponInputSystem(world);
    updateWeaponSwitchSystem(world);
    routeGrenadeInputSystem(world);
    updateThrowableInputSystem(world);
    updateReloadSystem(world);
    updateHitscanFireSystem(world, rapierWorld, camera);
    updateThrowableSystem(world, camera);
    processRemoteWeaponFireSystem(world, rapierWorld);
    processRemoteGrenadeSystem();
    updateGrenadeSystem(world, rapierWorld);
    processHitscanFeedback(world);
    clearWeaponFrameInputSystem(world);
    syncWeaponHudSystem(world);
    syncThrowableHudSystem(world);
  }, -2);

  return null;
}
