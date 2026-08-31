import { CuboidCollider, CapsuleCollider, RapierRigidBody, RigidBody, useRapier } from '@react-three/rapier';
import { useCallback, useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { Character, CharacterRef } from '@/core/traits/CharacterRef';
import { COLLISION_GROUPS } from '@/global/constants';
import type { ReactNode } from "react";
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { NameTagLabel } from '@/features/nameTag/components/NameTagLabel';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { ThreeRef } from '@/core/traits/ThreeRef';
import { ReceivesPlanetLightBounce } from '@/core/traits/ReceivesPlanetLightBounce';
import { WeaponRef } from '@/core/traits/WeaponRef';
import { ThrowableRef } from '@/core/traits/ThrowableRef';
import { resetBasicCameraState } from '@/core/systems/updateBasicCameraPosition';
import { useDissolveEntry } from '@/features/graphic/hooks/useDissolveEntry';
import { usePlayerDeathStore } from '@/features/player/death';
import type { RespawnPlayerHandler } from '@/features/player/death';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';
import * as THREE from 'three';
import PlayerBiomeTracker from '@/features/biome/PlayerBiomeTracker';
import PlayerMovementVFX from '@/features/player/PlayerMovementVFX';
import { dashSpeedLinesUniforms } from '@/features/graphic/postprocessing/DashSpeedLinesEffect';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { snowGlobePalette } from '@/features/graphic/visualPalette';
import { useTimeStore } from '@/features/time';
import { PlayerNightLight } from '@/features/player/components/PlayerNightLight';
import { StandardNodeMaterial } from '@/features/graphic/materials/StandardNodeMaterial';
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { playerSettings } from '@/features/player/constants';

const _targetPos = new THREE.Vector3();
const _playerFramePosition = new THREE.Vector3();
const PLAYER_SETUP_MAX_ATTEMPTS = 120;
const DEFAULT_PLAYER_POSITION: [number, number, number] = [0, 5, 0];
const MAX_DASH_EFFECT_SPEED = 22;
const PLAYER_ENTRY_FREEZE_MS = 1000;
const _standingScale = new THREE.Vector3(1, 1, 1);
const _proneScale = new THREE.Vector3(
  playerSettings.proneVisualScale.x,
  playerSettings.proneVisualScale.y,
  playerSettings.proneVisualScale.z,
);
const _visualOffset = new THREE.Vector3();


const Player = ({ position = DEFAULT_PLAYER_POSITION, children }: { position?: [number, number, number], children?: ReactNode }) => {
  const kootaWorld = useWorld();
  const { world: rapierWorld } = useRapier();
  const rbRef = useRef<RapierRigidBody>(null!);
  const bodyColliderRef = useRef<ReturnType<RapierRigidBody['collider']> | null>(null);
  const sensorColliderRef = useRef<ReturnType<RapierRigidBody['collider']> | null>(null);
  const meshRef = useRef<THREE.Group>(null!);
  const playerMaterialRef = useRef<MeshStandardNodeMaterial>(null);
  const groupRef = useRef<THREE.Group>(null!);
  const visualRef = useRef<THREE.Group>(null!);
  const respawnHandlerRef = useRef<RespawnPlayerHandler | null>(null);
  const positionRef = useRef(position);
  const previousFramePositionRef = useRef<THREE.Vector3 | null>(null);
  const smoothedPlayerSpeedRef = useRef(0);

  const localName = useNameTagStore(state => state.localName);
  const hasPlayerLight = useTimeStore(state => state.phase !== 'day');
  const isDead = usePlayerDeathStore(state => state.status === 'dead');
  const requestRespawn = useSpawnStore(state => state.requestRespawn);

  const isTransitionComplete = useLoadingStore(state => state.isTransitionComplete);
  const releasePlayerPhysics = useCallback(() => {
    kootaWorld.query(IsPlayer, CharacterRef).updateEach(([, controller]) => {
      const currentPosition = controller.characterRigidBody.translation();
      const frozenPosition = {
        x: currentPosition.x,
        y: currentPosition.y,
        z: currentPosition.z,
      };

      controller.verticalVelocity = 0;
      controller.targetTranslation = frozenPosition;
      controller.characterRigidBody.setNextKinematicTranslation(frozenPosition);
    });
    useLoadingStore.getState().setPlayerPhysicsFrozen(false);
  }, [kootaWorld]);
  // 플레이어 입장 시 dissolve 효과로 등장
  useDissolveEntry(groupRef, {
    duration: 3.0,
    freq: 4.0,
    edgeColor: '#7cf3ff',
    edgeIntensity: 2.0,
    enabled: isTransitionComplete,
  });

  useEffect(() => {
    if (!isTransitionComplete) return;
    const releaseTimer = window.setTimeout(releasePlayerPhysics, PLAYER_ENTRY_FREEZE_MS);
    return () => window.clearTimeout(releaseTimer);
  }, [isTransitionComplete, releasePlayerPhysics]);

  useEffect(() => {
    if (!groupRef.current) return;
    groupRef.current.visible = !isDead;

    bodyColliderRef.current?.setEnabled(!isDead);
    sensorColliderRef.current?.setEnabled(!isDead);
  }, [isDead]);

  useEffect(() => {
    positionRef.current = position;
  }, [position]);

  useFrame((_, delta) => {
    if (playerMaterialRef.current) {
      playerMaterialRef.current.emissiveIntensity = THREE.MathUtils.damp(
        playerMaterialRef.current.emissiveIntensity,
        hasPlayerLight ? 0.12 : 0,
        2.5,
        delta,
      );
    }

    if (rbRef.current && delta > 0) {
      const translation = rbRef.current.translation();
      _playerFramePosition.set(translation.x, translation.y, translation.z);
      usePlayerStatsStore.getState().setPosition([
        translation.x,
        translation.y,
        translation.z,
      ]);

      if (previousFramePositionRef.current) {
        const measuredSpeed = Math.min(
          _playerFramePosition.distanceTo(previousFramePositionRef.current) / delta,
          MAX_DASH_EFFECT_SPEED,
        );
        smoothedPlayerSpeedRef.current = THREE.MathUtils.damp(
          smoothedPlayerSpeedRef.current,
          measuredSpeed,
          14,
          delta,
        );
        dashSpeedLinesUniforms.playerSpeed.value = smoothedPlayerSpeedRef.current;
      } else {
        previousFramePositionRef.current = new THREE.Vector3();
      }

      previousFramePositionRef.current.copy(_playerFramePosition);
    }

    if (visualRef.current) {
      kootaWorld.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
        const pos = ctrl.visualPosition;
        visualRef.current!.position.set(pos.x, pos.y, pos.z);

        if (meshRef.current) {
          const targetScale = ctrl.isProne ? _proneScale : _standingScale;
          meshRef.current.scale.lerp(targetScale, 1 - Math.exp(-delta * 14));
          _visualOffset.set(0, ctrl.isProne ? playerSettings.proneVisualYOffset : 0, 0);
          meshRef.current.position.lerp(_visualOffset, 1 - Math.exp(-delta * 14));
        }

        if (ctrl.planarForward.lengthSq() > 0.001) {
          _targetPos.copy(pos).add(ctrl.planarForward);
          visualRef.current!.up.copy(ctrl.up);
          visualRef.current!.lookAt(_targetPos);
        }
      });
    }

  }, 1);

  useEffect(() => () => {
    dashSpeedLinesUniforms.playerSpeed.value = 0;
  }, []);

  // Once the rigid body's collider is ready, create the koota Character controller and spawn
  // the ECS player entity; retries across frames since the collider may not exist immediately.
  useEffect(() => {
    if (!rbRef.current || !rapierWorld) return;

    let playerEntity: ReturnType<typeof kootaWorld.spawn> | null = null;
    let disposed = false;
    let setupFrameId = 0;
    let setupAttempts = 0;

    // Attempts to create the controller + ECS entity once; returns true on success or when already done.
    const setupPlayer = () => {
      try {
        if (disposed || playerEntity) return true;
        const rawCollider = rbRef.current.collider(0);
        if (!rawCollider) return false;
        bodyColliderRef.current = rawCollider;
        sensorColliderRef.current = rbRef.current.collider(1);

        const controller = new Character(rapierWorld, rawCollider, rbRef.current);
        controller.visualObject = meshRef.current ?? null;

        playerEntity = kootaWorld.spawn(
          IsPlayer(),
          CharacterRef(controller),
          ThreeRef(meshRef.current),
          ReceivesPlanetLightBounce(),
          WeaponRef(),
          ThrowableRef(),
        );
        resetBasicCameraState();

        const respawnHandler = () => {
          const [x, y, z] = positionRef.current;
          const nextPosition = { x, y, z };

          rbRef.current.setTranslation(nextPosition, true);
          rbRef.current.setNextKinematicTranslation(nextPosition);
          controller.verticalVelocity = 0;
          controller.targetTranslation = nextPosition;
          controller.currentUp.set(x, y, z).normalize();
          if (controller.currentUp.lengthSq() < 0.000001) controller.currentUp.set(0, 1, 0);
          controller.oldUp.copy(controller.currentUp);
          controller.planarForward.set(0, 0, -1);
          controller.resetPosture();
          previousFramePositionRef.current = null;
          smoothedPlayerSpeedRef.current = 0;
          dashSpeedLinesUniforms.playerSpeed.value = 0;
          resetBasicCameraState();
          usePlayerStatsStore.getState().resetHealth();

          requestRespawn();
          return true;
        };

        respawnHandlerRef.current = respawnHandler;
        usePlayerDeathStore.getState().setRespawnHandler(respawnHandler);
        return true;
      } catch (e) {
        console.error("물리 엔진 초기화 중 오류:", e);
        return false;
      }
    };

    // Keeps retrying setupPlayer on successive animation frames until it succeeds or the attempt cap is hit.
    const retrySetupPlayer = () => {
      if (setupPlayer()) return;

      setupAttempts += 1;
      if (setupAttempts >= PLAYER_SETUP_MAX_ATTEMPTS) {
        console.error('[PlayerRenderer] Player collider was not ready; camera/player ECS setup was skipped.');
        return;
      }

      setupFrameId = requestAnimationFrame(retrySetupPlayer);
    };

    setupFrameId = requestAnimationFrame(retrySetupPlayer);

    return () => {
      disposed = true;
      cancelAnimationFrame(setupFrameId);
      if (respawnHandlerRef.current) {
        usePlayerDeathStore.getState().clearRespawnHandler(respawnHandlerRef.current);
        respawnHandlerRef.current = null;
      }
      bodyColliderRef.current = null;
      sensorColliderRef.current = null;
      if (playerEntity) playerEntity.destroy();
    };
  }, [kootaWorld, rapierWorld, requestRespawn]);

  return (
    <group ref={groupRef}>
      <PlayerBiomeTracker />
      <PlayerMovementVFX />
      <RigidBody
        ref={rbRef}
        type="kinematicPosition"
        position={position}
        colliders={false}
      >
        <PlayerNightLight />
        {/* userData: RemoteSnowballRenderer 충돌 핸들러에서 로컬 플레이어를 식별할 때 사용 */}
        <CapsuleCollider
          args={[playerSettings.standingCollider.halfHeight, playerSettings.standingCollider.radius]}
          collisionGroups={COLLISION_GROUPS.PLAYER}
        />
        <CuboidCollider args={[0.5, 1.0, 0.5]} sensor collisionGroups={COLLISION_GROUPS.PLAYER} />
        {/* 내 이름표 (주황색) — positionRef 공유로 완전 동기화 */}
        <group ref={visualRef} position={[0, 2.2, 0]}>
          <NameTagLabel displayName={localName} isLocal />
        </group>
        <mesh castShadow ref={meshRef}>
          <capsuleGeometry args={[0.5, 1, 16, 32]} />
          <StandardNodeMaterial
            ref={playerMaterialRef}
            color={snowGlobePalette.coral}
            emissive={snowGlobePalette.coral}
            emissiveIntensity={0}
          />
        </mesh>
      </RigidBody>
      {children}
    </group>
  );
};

// Thin public wrapper around the local Player component.
export default function PlayerRenderer({ position, children }: { position?: [number, number, number], children?: ReactNode }) {
  return <Player position={position}>{children}</Player>;
}
