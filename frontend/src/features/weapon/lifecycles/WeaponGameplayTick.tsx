import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { WeaponRef } from "@/core/traits/WeaponRef";
import { getCrosshairNdc } from "@/features/weapon/crosshairScreenPoint";
import { resolveScreenAim, type ScreenAim } from "@/features/weapon/screenAim";
import { publishScreenAim } from "@/features/weapon/stores/useScreenAimStore";
import { getWeaponDef, isFirearmWeaponDefinition } from "@/features/weapon/weaponDefs";
import { FRAME_PRIORITY } from "@/global/framePriorities";
import { useEffect } from "react";
import { useFrame } from "@react-three/fiber";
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
import { syncSecondaryWeaponSystem } from "@/features/weapon/systems/syncSecondaryWeaponSystem";
import { updateSecondaryGaugeSystem } from "@/features/weapon/systems/updateSecondaryGaugeSystem";
import { syncGrenadeStockSystem } from "@/features/weapon/systems/syncGrenadeStockSystem";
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

  useWeaponInputListener();

  useEffect(() => {
    return () => {
      publishScreenAim(null);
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

  useFrame((_, delta) => {
    syncSecondaryWeaponSystem(world);
    updateSecondaryGaugeSystem(world, delta);
    syncGrenadeStockSystem(world);
    updateWeaponInputSystem(world);
    updateWeaponSwitchSystem(world);
    routeGrenadeInputSystem(world);
    updateThrowableInputSystem(world);
    updateReloadSystem(world);
    syncWeaponHudSystem(world);
  }, FRAME_PRIORITY.weaponInput);

  useFrame(() => {
    updateThrowableSystem(world);
    processRemoteWeaponFireSystem(world, rapierWorld);
    processRemoteGrenadeSystem();
    updateGrenadeSystem(world);
  }, FRAME_PRIORITY.weaponSimulation);

  // Default-priority monster animation and Rapier interpolation have completed.
  // Use the live render camera instead of a camera captured by a React render.
  useFrame(({ camera, gl }) => {
    const ndc = getCrosshairNdc(gl.domElement);
    let screenAim: ScreenAim | undefined;
    if (ndc) world.query(IsPlayer, WeaponRef, CharacterRef).updateEach(([, weapon, character]) => {
      const def = getWeaponDef(weapon.currentWeaponId);
      if (!weapon.isAiming || !isFirearmWeaponDefinition(def)) return;
      screenAim = resolveScreenAim(world, rapierWorld, camera, ndc, def.range, character.rigidBody);
    });
    publishScreenAim(screenAim?.enemyId ?? null);
    if (ndc) updateHitscanFireSystem(world, rapierWorld, camera, screenAim);
    processHitscanFeedback(world);
    clearWeaponFrameInputSystem(world);
    syncWeaponHudSystem(world);
    syncThrowableHudSystem(world);
  }, FRAME_PRIORITY.hitscan);

  return null;
}
