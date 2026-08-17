import { useEffect } from "react";
import { useWeaponInputStore } from "@/features/weapon/stores/useWeaponInputStore";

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
    const reset = () => useWeaponInputStore.getState().reset();

    const onMouseDown = (event: MouseEvent) => {
      if (!canCaptureWeaponInput()) {
        reset();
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
        reset();
        return;
      }
      if (event.code === "KeyR") useWeaponInputStore.getState().pressReload();
      if (event.code === "Digit1") useWeaponInputStore.getState().requestWeaponSwitch("RIFLE");
      if (event.code === "Digit2") useWeaponInputStore.getState().requestWeaponSwitch("PISTOL");
    };
    const onContextMenu = (event: MouseEvent) => {
      if (canCaptureWeaponInput()) event.preventDefault();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") reset();
    };
    const onPointerLockChange = () => {
      if (!document.pointerLockElement) reset();
    };

    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", reset);
    window.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("pointerlockchange", onPointerLockChange);

    return () => {
      reset();
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", reset);
      window.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("pointerlockchange", onPointerLockChange);
    };
  }, []);
}
