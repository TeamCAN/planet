import { VisualUpdateBudget, visualAnimationInterval } from '@/features/player/visualAnimationLod';
import { getHitFeelSettings } from "@/features/weapon/hitFeelSettings";
import { latestEnemySnapshots, latestEnemyHits } from "@/features/network/networkEventQueue";
import { CuboidCollider, RigidBody, type RapierCollider, type RapierRigidBody } from "@react-three/rapier";
import { memo, useEffect, useRef, useLayoutEffect } from "react";
import { useFrame } from "@react-three/fiber";
import type { Entity } from "koota";
import { useWorld } from "koota/react";
import * as THREE from "three";
import type { MeshStandardNodeMaterial } from "three/webgpu";
import { EnemyRef } from "@/core/traits/EnemyRef";
import { ThreeRef } from "@/core/traits/ThreeRef";
import { COLLISION_GROUPS } from "@/global/constants";
import { ProceduralPlayerModel } from "@/features/player/components/ProceduralPlayerModel";
import {
  ENEMY_BODY_COLOR,
  ENEMY_COLLIDER,
  ENEMY_ELITE_BODY_COLOR,
  ENEMY_ELITE_SCALE,
  ENEMY_NORMAL_SCALE,
  ENEMY_PROJECTILE_COLOR,
  ENEMY_BOSS_BODY_COLOR,
  ENEMY_RANGED_BODY_COLOR,
  ENEMY_RANGED_ELITE_BODY_COLOR,
} from "@/features/enemy/constants";
import type { EnemySpawnConfig } from "@/features/enemy/types";
import { EnemyHealthBar } from "@/features/enemy/components/EnemyHealthBar";
import { registerRemoteAvatar, type RemoteAvatarVisualState } from '@/features/player/remoteAvatarCulling';

// Memoized: the spawner re-renders on every spawn or death, and each enemy is a full model.
export const EnemyRenderer = memo(function EnemyRenderer({ id, position, isElite = false, type = "MELEE", active = true, compactVisuals = true }: EnemySpawnConfig & { active?: boolean; compactVisuals?: boolean }) {
  const world = useWorld();
  const rbRef = useRef<RapierRigidBody>(null);
  const colliderRef = useRef<RapierCollider | null>(null);
  const meshRef = useRef<THREE.Group>(null);
  const avatarRef = useRef<THREE.Group>(null);
  const visualStateRef = useRef<RemoteAvatarVisualState>({ visible: true, animationInterval: 0 });
  const hitReactionRef = useRef<THREE.Group>(null);
  const materialRef = useRef<MeshStandardNodeMaterial>(null);
  const motionSpeedRef = useRef(0);
  const visualBudget = useRef(new VisualUpdateBudget());
  const seenHit = useRef(latestEnemyHits.get(id)?.hitSequence ?? 0);
  const smoothedPosition = useRef(new THREE.Vector3(...position));
  const smoothedRotation = useRef(new THREE.Quaternion());
  const serverRotation = useRef(new THREE.Quaternion());
  const localHit = useRef(new THREE.Vector3());
  const inverseRotation = useRef(new THREE.Quaternion());
  const entityRef = useRef<Entity | null>(null);
  const scale = isElite ? ENEMY_ELITE_SCALE : ENEMY_NORMAL_SCALE;

  const isRanged = type === "RANGED";
  const bodyColor = type === "BOSS" ? ENEMY_BOSS_BODY_COLOR : isRanged
    ? (isElite ? ENEMY_RANGED_ELITE_BODY_COLOR : ENEMY_RANGED_BODY_COLOR)
    : (isElite ? ENEMY_ELITE_BODY_COLOR : ENEMY_BODY_COLOR);

  useLayoutEffect(() => {
    if (!avatarRef.current) return;
    return registerRemoteAvatar(avatarRef.current, () => active, visualStateRef.current, () => smoothedPosition.current);
  }, [active, id]);

  useEffect(() => {
    const colliderHandle = colliderRef.current?.handle ?? null;
    if (colliderHandle === null) {
      console.warn(`[EnemyRenderer] Enemy collider handle was not ready for '${id}'.`);
    }

    const snapshot = latestEnemySnapshots.get(id);
    if (snapshot && rbRef.current) {
      rbRef.current.setTranslation(snapshot.position, false);
      rbRef.current.setRotation(snapshot.rotation, false);
    }
    const maxHp = snapshot?.maxHp ?? 0;
    const moveSpeed = snapshot?.moveSpeed ?? 0;
    const entity = world.spawn(
      EnemyRef({
        id,
        hp: snapshot?.hp ?? 0,
        maxHp,
        isElite,
        targetId: null,
        moveSpeed,
        colliderHandle,
        rigidBody: rbRef.current,
        motionSpeedRef,
        lastHitAt: 0,
        flashUntil: 0,
        hitStopUntil: 0,
        hitReactUntil: 0,
        lastHitDirection: { x: 0, y: 0, z: 1 },
        lastHitWeaponId: "RIFLE",
        nextContactDamageAt: 0,
        nextTerrainSnapAt: 0,
        terrainSnapPosition: null,
        terrainSnapUp: null,
      }),
      ThreeRef(meshRef.current ?? undefined),
    );
    entityRef.current = entity;

    return () => {
      entityRef.current = null;
      entity.destroy();
    };
  }, [id, isElite, world]);

  useFrame((state, delta) => {
    let newHit = false;
    let flashUntil = 0;
    let hitStopUntil = 0;
    let hitReactUntil = 0;
    let lastHitAt = 0;
    let hitDirection = { x: 0, y: 0, z: 1 };
    let hitWeaponId = "RIFLE";

    // Read this enemy's own entity directly: querying every enemy from every renderer made
    // each frame O(enemies^2). AoS traits hand back the stored object, so writes persist.
    const enemy = entityRef.current?.isAlive() ? entityRef.current.get(EnemyRef) : undefined;
    if (enemy) {
      const snapshot = latestEnemySnapshots.get(id);
      if (snapshot) {
        const hit = latestEnemyHits.get(id);
        const sequence = hit?.hitSequence ?? 0;
        if (sequence > seenHit.current) {
          seenHit.current = sequence;
          newHit = true;
          const weapon = hit?.weapon ?? "RIFLE";
          const settings = getHitFeelSettings(weapon);
          const hitAt = performance.now();
          enemy.lastHitAt = hitAt;
          enemy.flashUntil = hitAt + (weapon === "PISTOL" ? 180 : 110);
          enemy.hitStopUntil = hitAt + settings.hitStopMs;
          enemy.hitReactUntil = hitAt + settings.hitStopMs + settings.reactMs;
          enemy.lastHitWeaponId = weapon;
          const direction = hit?.direction ?? { x: 0, y: 0, z: 1 };
          localHit.current.set(direction.x, direction.y, direction.z);
          inverseRotation.current.set(snapshot.rotation.x, snapshot.rotation.y, snapshot.rotation.z, snapshot.rotation.w).invert();
          localHit.current.applyQuaternion(inverseRotation.current);
          enemy.lastHitDirection = { x: localHit.current.x, y: localHit.current.y, z: localHit.current.z };
        }
        enemy.hp = snapshot.hp; enemy.maxHp = snapshot.maxHp; enemy.moveSpeed = snapshot.moveSpeed;
        const body = rbRef.current;
        if (body) {
          const pose = body.translation();
          const rotation = body.rotation();
          smoothedPosition.current.set(pose.x, pose.y, pose.z);
          const distance = smoothedPosition.current.distanceTo(snapshot.position);
          const alpha = distance > 6 ? 1 : 1 - Math.exp(-24 * Math.min(delta, 0.05));
          smoothedPosition.current.lerp(snapshot.position, alpha);
          smoothedRotation.current.set(rotation.x, rotation.y, rotation.z, rotation.w);
          serverRotation.current.set(snapshot.rotation.x, snapshot.rotation.y, snapshot.rotation.z, snapshot.rotation.w);
          smoothedRotation.current.slerp(serverRotation.current, alpha);
          motionSpeedRef.current = delta > 0 ? Math.min(10, distance * alpha / delta) : 0;
          body.setNextKinematicTranslation(smoothedPosition.current);
          body.setNextKinematicRotation(smoothedRotation.current);
        }
      }
      flashUntil = enemy.flashUntil;
      hitStopUntil = enemy.hitStopUntil;
      hitReactUntil = enemy.hitReactUntil;
      lastHitAt = enemy.lastHitAt;
      hitDirection = enemy.lastHitDirection;
      hitWeaponId = enemy.lastHitWeaponId;
    }

    const modelPosition = meshRef.current?.matrixWorld.elements;
    const cameraPosition = state.camera.matrixWorld.elements;
    const distanceSq = modelPosition ? (modelPosition[12] - cameraPosition[12]) ** 2
      + (modelPosition[13] - cameraPosition[13]) ** 2 + (modelPosition[14] - cameraPosition[14]) ** 2 : 0;
    // Pose interpolation and collider targets above still run every frame.
    const interval = Math.max(visualAnimationInterval(distanceSq), visualStateRef.current.animationInterval);
    if (!visualBudget.current.consume(delta, interval, newHit && visualStateRef.current.visible)) return;
    const now = performance.now();
    const reactionGroup = hitReactionRef.current;
    if (reactionGroup) {
      const isHitStopped = now < hitStopUntil;
      const reactDuration = Math.max(1, hitReactUntil - hitStopUntil);
      const reactT = now < hitReactUntil
        ? THREE.MathUtils.clamp((now - hitStopUntil) / reactDuration, 0, 1)
        : 1;
      const wobble = now < hitReactUntil
        ? Math.sin((now - lastHitAt) * 0.12) * (1 - reactT)
        : 0;
      const strength = hitWeaponId === "PISTOL" ? 1.25 : 0.8;

      reactionGroup.scale.set(
        1 + (isHitStopped ? 0.16 * strength : 0),
        1 - (isHitStopped ? 0.08 * strength : 0),
        1 + (isHitStopped ? 0.2 * strength : 0),
      );
      reactionGroup.rotation.x = -hitDirection.z * 0.1 * strength * (1 - reactT) + wobble * 0.015;
      reactionGroup.rotation.z = hitDirection.x * 0.08 * strength * (1 - reactT) + wobble * 0.01;
    }

    const material = materialRef.current;
    if (!material) return;
    const isFlashing = now < flashUntil;
    material.color.set(isFlashing ? "#fff4b0" : bodyColor);
    material.emissive.set(isFlashing ? "#ff7a2b" : bodyColor);
    material.emissiveIntensity = isFlashing ? (hitWeaponId === "PISTOL" ? 3.5 : 2.4) * Math.min(1, (flashUntil - now) / 60) : 0;
  });

  return (
    <RigidBody
      ref={rbRef}
      type="kinematicPosition"
      position={position}
      colliders={false}
      collisionGroups={COLLISION_GROUPS.ENEMY}
    >
      <CuboidCollider
        ref={(collider) => {
          colliderRef.current = collider;
        }}
        args={[ENEMY_COLLIDER.halfExtent * scale, ENEMY_COLLIDER.halfExtent * scale, ENEMY_COLLIDER.halfExtent * scale]}
        position={[0, ENEMY_COLLIDER.centerY * scale, 0]}
        collisionGroups={COLLISION_GROUPS.ENEMY}
      />
      <group ref={avatarRef} scale={scale}>
        <group position={[0, 2.25, 0]}>
          <EnemyHealthBar enemyId={id} entityRef={entityRef} />
        </group>
        {/* 원거리 몹은 투사체와 같은 색의 코어를 띄워 멀리서도 구분되게 한다 */}
        {isRanged && (
          <mesh position={[0, 1.55, 0]}>
            <icosahedronGeometry args={[0.22, 1]} />
            <meshBasicMaterial color={ENEMY_PROJECTILE_COLOR} toneMapped={false} />
          </mesh>
        )}
        <group ref={hitReactionRef}>
          <ProceduralPlayerModel
            rootRef={meshRef}
            primaryMaterialRef={materialRef}
            motionSpeedRef={motionSpeedRef}
            sampleGround={false}
            visualLod
            visualStateRef={visualStateRef}
            bodyColor={bodyColor}
            // Enemies come in crowds; one shadow caster each in every cascade is too many draws.
            castShadow={false}
            // Enemies mount constantly; per-enemy shader graphs recompiled every material each spawn.
            sharedShaders
            compactEnemy={compactVisuals}
          />
        </group>
      </group>
    </RigidBody>
  );
});
