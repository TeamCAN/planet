import { markPoseInput, markPoseStage } from '@/global/utils/poseTelemetry';
import { isCpuFrameProfilerActive } from '@/global/utils/cpuFrameProfiler';
import { isColliderWorldReady } from '@/global/utils/colliderReadiness';
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { WeaponRef } from "@/core/traits/WeaponRef";
import { getCrosshairNdc, observeCrosshairLayout } from "@/features/weapon/crosshairScreenPoint";
import { beginAimQueryBatch, endAimQueryBatch, resolveScreenAim, type ScreenAim } from "@/features/weapon/screenAim";
import { publishScreenAim } from "@/features/weapon/stores/useScreenAimStore";
import { getWeaponDef, isFirearmWeaponDefinition } from "@/features/weapon/weaponDefs";
import { FRAME_PRIORITY } from "@/global/framePriorities";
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
  const canvas = useThree(state => state.gl.domElement);
  useEffect(() => observeCrosshairLayout(canvas), [canvas]);

  useWeaponInputListener();
  useEffect(() => useWeaponInputStore.subscribe((state, previous) => {
    if (state.triggerHeld !== previous.triggerHeld || state.aimHeld !== previous.aimHeld || state.triggerPressSeq !== previous.triggerPressSeq || state.reloadPressSeq !== previous.reloadPressSeq || state.switchWeaponRequestSeq !== previous.switchWeaponRequestSeq) markPoseInput('weapon');
  }), []);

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
    if (!isColliderWorldReady(rapierWorld)) return;
    syncSecondaryWeaponSystem(world);
    updateSecondaryGaugeSystem(world, delta);
    syncGrenadeStockSystem(world);
    updateWeaponInputSystem(world);
    markPoseStage('weapon input', 'weapon');
    updateWeaponSwitchSystem(world);
    routeGrenadeInputSystem(world);
    updateThrowableInputSystem(world);
    updateReloadSystem(world);
    syncWeaponHudSystem(world);
  }, FRAME_PRIORITY.weaponInput);

  useFrame(() => {
    if (!isColliderWorldReady(rapierWorld)) return;
    updateThrowableSystem(world);
    processRemoteWeaponFireSystem(world, rapierWorld);
    processRemoteGrenadeSystem();
    updateGrenadeSystem(world);
  }, FRAME_PRIORITY.weaponSimulation);

  // Default-priority monster animation and Rapier interpolation have completed.
  // Use the live render camera instead of a camera captured by a React render.
  useFrame(({ camera, gl }) => {
    if (!isColliderWorldReady(rapierWorld)) return;
    if (isCpuFrameProfilerActive()) markPoseStage('aim', 'look', [...camera.position.toArray(), ...camera.quaternion.toArray()]);
    let screenAim: ScreenAim | undefined;
    let canFire = false;
    beginAimQueryBatch();
    try {
      world.query(IsPlayer, WeaponRef, CharacterRef).updateEach(([, weapon, character]) => {
        const def = getWeaponDef(weapon.currentWeaponId);
        if (!isFirearmWeaponDefinition(def)) return;
        if (!weapon.isAiming && !weapon.triggerHeld && !weapon.triggerPressedThisFrame) return;
        const ndc = getCrosshairNdc(gl.domElement, weapon.triggerHeld || weapon.triggerPressedThisFrame);
        if (!ndc) return;
        canFire = true;
        if (!weapon.isAiming) return;
        screenAim = resolveScreenAim(world, rapierWorld, camera, ndc, def.range, character.rigidBody);
      });
      publishScreenAim(screenAim?.enemyId ?? null);
      if (canFire) updateHitscanFireSystem(world, rapierWorld, camera, screenAim);
    } finally { endAimQueryBatch(); }
    processHitscanFeedback(world);
    clearWeaponFrameInputSystem(world);
    syncWeaponHudSystem(world);
    syncThrowableHudSystem(world);
  }, FRAME_PRIORITY.hitscan);

  return null;
}
