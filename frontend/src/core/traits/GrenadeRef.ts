import { trait } from "koota";
import type { RapierRigidBody } from "@react-three/rapier";
import type { Collider } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { ThrowableId } from "@/features/weapon/throwableDefs";

export const GrenadeRef = trait(() => ({}) as unknown as Grenade);

export class Grenade {
  grenadeId: string;
  ownerPeerId: string;
  throwableId: ThrowableId;
  rigidBody: RapierRigidBody;
  collider: Collider;
  spawnedAt: number;
  remainingFuseMs: number;
  isRemote: boolean;
  ignoreOwnerUntil: number;
  ownerCollisionRestored = false;
  exploded = false;
  targetPosition = new THREE.Vector3();
  targetRotation = new THREE.Quaternion();

  constructor(args: {
    grenadeId: string;
    ownerPeerId: string;
    throwableId: ThrowableId;
    rigidBody: RapierRigidBody;
    collider: Collider;
    spawnedAt: number;
    remainingFuseMs: number;
    isRemote: boolean;
    ignoreOwnerUntil: number;
  }) {
    this.grenadeId = args.grenadeId;
    this.ownerPeerId = args.ownerPeerId;
    this.throwableId = args.throwableId;
    this.rigidBody = args.rigidBody;
    this.collider = args.collider;
    this.spawnedAt = args.spawnedAt;
    this.remainingFuseMs = args.remainingFuseMs;
    this.isRemote = args.isRemote;
    this.ignoreOwnerUntil = args.ignoreOwnerUntil;
  }
}
