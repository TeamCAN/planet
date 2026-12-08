import type { SecondaryWeaponId, WeaponId } from "@/features/weapon/weaponDefs";
import { secondaryWeaponModelRegistry } from "@/features/weapon/secondaryWeaponModels";
import { weaponModelRegistry } from "@/features/weapon/weaponModelRegistry";

interface HeldWeaponModelProps {
  weaponId: WeaponId;
  // 보조무기 슬롯을 차지한 종결 무기. 권총이면 기본 모델을 쓴다.
  secondaryWeaponId?: SecondaryWeaponId;
}

export function HeldWeaponModel({ weaponId, secondaryWeaponId = "PISTOL" }: HeldWeaponModelProps) {
  const Model = weaponId === "PISTOL" && secondaryWeaponId !== "PISTOL"
    ? secondaryWeaponModelRegistry[secondaryWeaponId] ?? weaponModelRegistry.PISTOL
    : weaponModelRegistry[weaponId];
  return <Model />;
}
