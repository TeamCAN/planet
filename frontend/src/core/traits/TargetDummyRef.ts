import { trait } from "koota";
import type { WeaponId } from "@/features/weapon/weaponDefs";

export const TargetDummyRef = trait(() => ({
  id: "",
  colliderHandle: null as number | null,
  flashUntil: 0,
  lastHitAt: 0,
  hitStopUntil: 0,
  hitReactUntil: 0,
  lastHitDirection: { x: 0, y: 0, z: 1 },
  lastHitWeaponId: "RIFLE" as WeaponId,
}));
