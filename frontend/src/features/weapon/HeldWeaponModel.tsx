import type { WeaponId } from "@/features/weapon/weaponDefs";
import { weaponModelRegistry } from "@/features/weapon/weaponModelRegistry";

interface HeldWeaponModelProps {
  weaponId: WeaponId;
}

export function HeldWeaponModel({ weaponId }: HeldWeaponModelProps) {
  const Model = weaponModelRegistry[weaponId];
  return <Model />;
}
