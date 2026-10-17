import { useEffect, useMemo, useRef } from "react";
import { BallCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import { useWorld } from "koota/react";
import * as THREE from "three";
import { Grenade, GrenadeRef } from "@/core/traits/GrenadeRef";
import { ReceivesPlanetLightBounce } from "@/core/traits/ReceivesPlanetLightBounce";
import { ThreeRef } from "@/core/traits/ThreeRef";
import { COLLISION_GROUPS } from "@/global/constants";
import { useGrenadeStore, type GrenadeSpawnRequest } from "@/features/weapon/stores/useGrenadeStore";
import { THROWABLE_DEFS } from "@/features/weapon/throwableDefs";
import { StandardNodeMaterial } from "@/features/graphic/materials/StandardNodeMaterial";

const OWNER_COLLISION_IGNORE_MS = 250;
const GRENADE_SETUP_MAX_ATTEMPTS = 30;
const GRENADE_LINEAR_DAMPING = 0.18;
const GRENADE_ANGULAR_DAMPING = 0.12;
const GRENADE_FRICTION = 0.8;
const GRENADE_RESTITUTION = 0.1;

function getInitialCollisionGroups(request: GrenadeSpawnRequest) {
  return request.isRemote ? COLLISION_GROUPS.GRENADE_IGNORE_REMOTE_PLAYER : COLLISION_GROUPS.GRENADE_IGNORE_PLAYER;
}

function GrenadeInstance({ request }: { request: GrenadeSpawnRequest }) {
  const kootaWorld = useWorld();
  const rbRef = useRef<RapierRigidBody>(null!);
  const groupRef = useRef<THREE.Group>(null);
  const grenadeRef = useRef<Grenade | null>(null);
  const def = THROWABLE_DEFS[request.throwableId];
  const initialCollisionGroups = getInitialCollisionGroups(request);
  const geometry = useMemo(() => new THREE.IcosahedronGeometry(def.radius, 2), [def.radius]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useEffect(() => {
    if (!rbRef.current) return;

    let entity: ReturnType<typeof kootaWorld.spawn> | null = null;
    let disposed = false;
    let setupFrameId = 0;
    let setupAttempts = 0;

    const setupGrenade = () => {
      if (disposed || entity) return true;
      const collider = rbRef.current.collider(0);
      if (!collider) return false;

      rbRef.current.setTranslation(request.position, true);
      rbRef.current.setLinvel(request.velocity, true);
      collider.setCollisionGroups(initialCollisionGroups);

      const grenade = new Grenade({
        grenadeId: request.grenadeId,
        ownerPeerId: request.ownerPeerId,
        throwableId: request.throwableId,
        rigidBody: rbRef.current,
        collider,
        spawnedAt: request.spawnedAt,
        remainingFuseMs: request.remainingFuseMs,
        isRemote: request.isRemote,
        ignoreOwnerUntil: request.spawnedAt + OWNER_COLLISION_IGNORE_MS,
      });
      grenade.targetPosition.set(request.position.x, request.position.y, request.position.z);
      grenadeRef.current = grenade;
      entity = kootaWorld.spawn(
        GrenadeRef(grenade),
        ThreeRef(groupRef.current ?? undefined),
        ReceivesPlanetLightBounce(),
      );
      return true;
    };

    const retrySetupGrenade = () => {
      if (setupGrenade()) return;
      setupAttempts += 1;
      if (setupAttempts >= GRENADE_SETUP_MAX_ATTEMPTS) {
        console.error("[GrenadeRenderer] Grenade collider was not ready; spawn skipped.");
        useGrenadeStore.getState().removeGrenade(request.grenadeId);
        return;
      }
      setupFrameId = requestAnimationFrame(retrySetupGrenade);
    };

    setupFrameId = requestAnimationFrame(retrySetupGrenade);

    return () => {
      disposed = true;
      cancelAnimationFrame(setupFrameId);
      entity?.destroy();
      grenadeRef.current = null;
    };
  }, [initialCollisionGroups, kootaWorld, request]);

  return (
    <RigidBody
      ref={rbRef}
      type="dynamic"
      colliders={false}
      // 작고 빠른 공이라 프레임이 떨어지면 한 스텝에 지면을 뚫고 지나가 땅속에서 터진다. 연속 충돌 검사로 막는다.
      ccd
      position={[request.position.x, request.position.y, request.position.z]}
      linearDamping={GRENADE_LINEAR_DAMPING}
      angularDamping={GRENADE_ANGULAR_DAMPING}
    >
      <BallCollider
        args={[def.radius]}
        collisionGroups={initialCollisionGroups}
        friction={GRENADE_FRICTION}
        restitution={GRENADE_RESTITUTION}
      />
      <group ref={groupRef}>
        <mesh castShadow receiveShadow geometry={geometry}>
          <StandardNodeMaterial color="#293136" roughness={0.55} />
        </mesh>
      </group>
    </RigidBody>
  );
}

export function GrenadeRenderer() {
  const grenades = useGrenadeStore((state) => state.grenades);
  return (
    <>
      {Object.values(grenades).map((request) => (
        <GrenadeInstance key={request.grenadeId} request={request} />
      ))}
    </>
  );
}
