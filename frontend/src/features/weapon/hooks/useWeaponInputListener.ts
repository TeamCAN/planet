import { useEffect } from "react";
import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";
import { useWeaponInputStore } from "@/features/weapon/stores/useWeaponInputStore";
import { useThrowableInputStore } from "@/features/weapon/stores/useThrowableInputStore";
import { WEAPON_ORDER } from "@/features/weapon/weaponDefs";

const WHEEL_SWITCH_THROTTLE_MS = 120;

function canCaptureWeaponInput() {
  const active = document.activeElement;
  const isEditable =
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    active instanceof HTMLSelectElement ||
    active?.getAttribute("contenteditable") === "true";

  return Boolean(document.pointerLockElement) && !isEditable;
}

export function useWeaponInputListener() {
  useEffect(() => {
    const release = () => {
      useWeaponInputStore.getState().release();
      useThrowableInputStore.getState().releaseThrow();
    };
    let lastWheelSwitchAt = 0;

    const onMouseDown = (event: MouseEvent) => {
      if (!canCaptureWeaponInput()) {
        release();
        return;
      }
      if (event.button === 0) useWeaponInputStore.getState().pressTrigger();
      if (event.button === 2) useWeaponInputStore.getState().setAimHeld(true);
    };
    const onMouseUp = (event: MouseEvent) => {
      if (event.button === 0) useWeaponInputStore.getState().setTriggerHeld(false);
      if (event.button === 2) useWeaponInputStore.getState().setAimHeld(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (!canCaptureWeaponInput()) {
        release();
        return;
      }
      if (event.code === "KeyR") useWeaponInputStore.getState().pressReload();
      if (event.code === "Digit1") useWeaponInputStore.getState().requestWeaponSwitch("RIFLE");
      if (event.code === "Digit2") useWeaponInputStore.getState().requestWeaponSwitch("PISTOL");
      if (event.code === "Digit3") useWeaponInputStore.getState().requestWeaponSwitch("GRENADE");
      if (event.code === "KeyG") useThrowableInputStore.getState().pressThrow();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "KeyG") useThrowableInputStore.getState().releaseThrow();
    };
    const onWheel = (event: WheelEvent) => {
      if (!canCaptureWeaponInput()) {
        release();
        return;
      }
      event.preventDefault();
      if (event.deltaY === 0) return;

      const now = performance.now();
      if (now - lastWheelSwitchAt < WHEEL_SWITCH_THROTTLE_MS) return;
      lastWheelSwitchAt = now;

      const currentWeaponId = useWeaponHudStore.getState().weaponId;
      const currentIndex = WEAPON_ORDER.indexOf(currentWeaponId);
      const fallbackIndex = 0;
      const baseIndex = currentIndex >= 0 ? currentIndex : fallbackIndex;
      const direction = event.deltaY > 0 ? 1 : -1;
      const nextIndex = (baseIndex + direction + WEAPON_ORDER.length) % WEAPON_ORDER.length;
      useWeaponInputStore.getState().requestWeaponSwitch(WEAPON_ORDER[nextIndex]);
    };
    const onContextMenu = (event: MouseEvent) => {
      if (canCaptureWeaponInput()) event.preventDefault();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") release();
    };
    const onPointerLockChange = () => {
      if (!document.pointerLockElement) release();
    };

    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("blur", release);
    window.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("pointerlockchange", onPointerLockChange);

    return () => {
      release();
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("blur", release);
      window.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("pointerlockchange", onPointerLockChange);
    };
  }, []);
}
