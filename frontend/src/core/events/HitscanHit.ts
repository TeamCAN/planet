import { trait, type Entity } from "koota";
import * as THREE from "three";
import type { WeaponId } from "@/features/weapon/weaponDefs";

export type HitscanTargetKind = "targetDummy" | "enemy" | "player";

export interface HitscanTargetCandidate {
  shotId: string;
  targetKind: HitscanTargetKind | null;
  targetId: string | null;
  hitPosition: THREE.Vector3;
  hitDirection: THREE.Vector3;
  weaponId: WeaponId;
}

export interface HitscanTargetCandidatePayload {
  knockbackMultiplier?: number;
  shotId: string;
  targetKind: HitscanTargetKind | null;
  targetId: string | null;
  hitPosition: { x: number; y: number; z: number };
  hitDirection: { x: number; y: number; z: number };
  weaponId: WeaponId;
}

export function toHitscanTargetCandidatePayload(
  candidate: HitscanTargetCandidate,
): HitscanTargetCandidatePayload {
  return {
    shotId: candidate.shotId,
    targetKind: candidate.targetKind,
    targetId: candidate.targetId,
    hitPosition: {
      x: candidate.hitPosition.x,
      y: candidate.hitPosition.y,
      z: candidate.hitPosition.z,
    },
    hitDirection: {
      x: candidate.hitDirection.x,
      y: candidate.hitDirection.y,
      z: candidate.hitDirection.z,
    },
    weaponId: candidate.weaponId,
  };
}

export function fromHitscanTargetCandidatePayload(
  payload: HitscanTargetCandidatePayload,
): HitscanTargetCandidate {
  return {
    shotId: payload.shotId,
    targetKind: payload.targetKind,
    targetId: payload.targetId,
    hitPosition: new THREE.Vector3(payload.hitPosition.x, payload.hitPosition.y, payload.hitPosition.z),
    hitDirection: new THREE.Vector3(payload.hitDirection.x, payload.hitDirection.y, payload.hitDirection.z),
    weaponId: payload.weaponId,
  };
}

export const HitscanHit = trait(() => ({
  shotId: "",
  ownerEntity: null as Entity | null,
  targetKind: null as HitscanTargetKind | null,
  targetId: null as string | null,
  hitPosition: new THREE.Vector3(),
  hitDirection: new THREE.Vector3(),
  weaponId: "RIFLE" as WeaponId,
  ownerProcessed: false,
  targetProcessed: false,
}));
