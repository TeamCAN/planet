import { trait, type Entity } from "koota";
import * as THREE from "three";
import type { WeaponId } from "@/features/weapon/weaponDefs";

export const HitscanHit = trait(() => ({
  ownerEntity: null as Entity | null,
  targetKind: null as "targetDummy" | null,
  targetId: null as string | null,
  hitPosition: new THREE.Vector3(),
  weaponId: "RIFLE" as WeaponId,
  ownerProcessed: false,
  targetProcessed: false,
}));
