import { cameraSettings } from "@/features/camera/constants";
import { useProgressionStore } from "@/features/progression/useProgressionStore";
import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";
import { getSecondaryWeaponDef, SECONDARY_WEAPON_DEFS } from "@/features/weapon/weaponDefs";

// 지금 든 무기의 조준 시야각. 조준경이 달린 보조무기만 기본값보다 좁다.
export function getHeldWeaponAimFov() {
  if (useWeaponHudStore.getState().weaponId !== "PISTOL") return cameraSettings.aimFov;
  return getSecondaryWeaponDef().aimFov ?? cameraSettings.aimFov;
}

// 조준경으로 들여다보는 중인지. 조준경 화면과 약점 표시가 이 값을 따른다.
export function useIsScopedIn() {
  const aimingSecondary = useWeaponHudStore((state) => state.isAiming && state.weaponId === "PISTOL");
  const hasScope = useProgressionStore((state) => SECONDARY_WEAPON_DEFS[state.snapshot.stats.secondaryWeapon]?.aimFov !== undefined);
  return aimingSecondary && hasScope;
}
