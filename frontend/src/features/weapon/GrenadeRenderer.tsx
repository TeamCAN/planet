import { useEffect, useMemo, useRef, useState } from "react";
import { BallCollider, RigidBody, useBeforePhysicsStep, useAfterPhysicsStep, type RapierRigidBody } from "@react-three/rapier";
import { useWorld } from "koota/react";
import * as THREE from "three";
import { Grenade, GrenadeRef } from "@/core/traits/GrenadeRef";
import { ReceivesPlanetLightBounce } from "@/core/traits/ReceivesPlanetLightBounce";
import { ThreeRef } from "@/core/traits/ThreeRef";
import { COLLISION_GROUPS } from "@/global/constants";
import { useGrenadeStore, type GrenadeSpawnRequest } from "@/features/weapon/stores/useGrenadeStore";
import { THROWABLE_DEFS } from "@/features/weapon/throwableDefs";
import { grenadePhysics } from "@/features/weapon/grenadePhysics";
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { injectPlanetShader } from '@/features/graphic/modifiers/injectPlanetLightBounceShader';
import { captureGrenadeIncomingVelocity, createGrenadeBounceState, updateGrenadeGroundBounce } from './utils/grenadeGroundBounce';

const OWNER_COLLISION_IGNORE_MS = 250;
const GRENADE_SETUP_MAX_ATTEMPTS = 30;

function getInitialCollisionGroups(request: GrenadeSpawnRequest) {
  return request.isRemote ? COLLISION_GROUPS.GRENADE_IGNORE_REMOTE_PLAYER : COLLISION_GROUPS.GRENADE_IGNORE_PLAYER;
}

interface GrenadeVisual {
  geometry: THREE.IcosahedronGeometry;
  material: MeshStandardNodeMaterial;
}

function GrenadeInstance({ request, visual }: { request: GrenadeSpawnRequest; visual: GrenadeVisual }) {
  const kootaWorld = useWorld();
  const rbRef = useRef<RapierRigidBody>(null!);
  const groupRef = useRef<THREE.Group>(null);
  const grenadeRef = useRef<Grenade | null>(null);
  const bounce = useRef(createGrenadeBounceState());
  const initialCollisionGroups = getInitialCollisionGroups(request);
  const def = THROWABLE_DEFS[request.throwableId];
  // 던진 순간의 계수로 고정한다. 날아가는 도중 leva 값이 바뀌어도 이 수류탄은 그대로다.
  const [physics] = useState(() => ({ ...grenadePhysics }));

  useBeforePhysicsStep(() => {
    if (rbRef.current && grenadeRef.current && !grenadeRef.current.exploded) {
      captureGrenadeIncomingVelocity(rbRef.current, bounce.current);
    }
  });
  useAfterPhysicsStep(world => {
    if (rbRef.current && grenadeRef.current && !grenadeRef.current.exploded) {
      updateGrenadeGroundBounce(world, rbRef.current, grenadeRef.current.collider, bounce.current);
    }
  });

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
      bounce.current.heading.set(request.velocity.x, request.velocity.y, request.velocity.z).normalize();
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
      linearDamping={physics.linearDamping}
      angularDamping={physics.angularDamping}
    >
      <BallCollider
        args={[def.radius]}
        collisionGroups={initialCollisionGroups}
        friction={physics.friction}
        restitution={physics.restitution}
      />
      <group ref={groupRef}>
        <mesh castShadow receiveShadow geometry={visual.geometry} material={visual.material} dispose={null} />
      </group>
    </RigidBody>
  );
}

export function GrenadeRenderer() {
  const grenades = useGrenadeStore((state) => state.grenades);
  const visual = useMemo<GrenadeVisual>(() => {
    const material = new MeshStandardNodeMaterial({ color: '#293136', roughness: 0.55 });
    // Install the final graph before warming it, rather than replacing it after the first throw.
    injectPlanetShader(material);
    return { geometry: new THREE.IcosahedronGeometry(THROWABLE_DEFS.FRAG_GRENADE.radius, 2), material };
  }, []);
  useEffect(() => () => { visual.geometry.dispose(); visual.material.dispose(); }, [visual]);
  return (
    <>
      <mesh name="grenade-preparation" visible={false} frustumCulled={false}
        userData={{ prepareForGameplay: true }} geometry={visual.geometry} material={visual.material}
        castShadow receiveShadow dispose={null} />
      {Object.values(grenades).map((request) => (
        <GrenadeInstance key={request.grenadeId} request={request} visual={visual} />
      ))}
    </>
  );
}
