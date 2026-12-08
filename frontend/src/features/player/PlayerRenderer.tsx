import { useCharacterAppearanceStore } from './stores/useCharacterAppearanceStore';
import { isColliderWorldReady } from '@/global/utils/colliderReadiness';
import { CuboidCollider, CapsuleCollider, RapierRigidBody, RigidBody, useRapier } from '@react-three/rapier';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { Character, CharacterRef } from '@/core/traits/CharacterRef';
import { COLLISION_GROUPS } from '@/global/constants';
import type { ReactNode } from "react";
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { scheduleLoadingRetry } from '@/global/utils/loadingScheduler';
import { prepareInvisiblePlayerReveal } from '@/features/player/prepareInvisiblePlayerReveal';
import { endLoadingSegment, markLoading } from '@/global/utils/loadingMetrics';
import { beginCpuSection, endCpuSection } from '@/global/utils/cpuFrameProfiler';
import { ThreeRef } from '@/core/traits/ThreeRef';
import { ReceivesPlanetLightBounce } from '@/core/traits/ReceivesPlanetLightBounce';
import { WeaponRef } from '@/core/traits/WeaponRef';
import { useWeaponInputStore } from '@/features/weapon/stores/useWeaponInputStore';
import { ThrowableRef } from '@/core/traits/ThrowableRef';
import { resetBasicCameraState } from '@/core/systems/updateBasicCameraPosition';
import { useDissolveEntry } from '@/features/graphic/hooks/useDissolveEntry';
import { usePlayerDeathStore } from '@/features/player/death';
import type { RespawnPlayerHandler } from '@/features/player/death';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';
import { useSpawnProtectionStore } from '@/features/spawn/stores/useSpawnProtectionStore';
import * as THREE from 'three';
import PlayerBiomeTracker from '@/features/biome/PlayerBiomeTracker';
import PlayerMovementVFX from '@/features/player/PlayerMovementVFX';
import PlayerWindEffect from '@/features/weather/PlayerWindEffect';
import { dashSpeedLinesUniforms } from '@/features/graphic/postprocessing/DashSpeedLinesEffect';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { useTimeStore } from '@/features/time';
import { PlayerNightLight } from '@/features/player/components/PlayerNightLight';
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { ProceduralPlayerModel } from '@/features/player/components/ProceduralPlayerModel';
import { DEFAULT_PLAYER_COLOR, getPlayerColor } from '@/features/player/playerColor';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { playerSettings } from '@/features/player/constants';
import { StunStars } from '@/features/graphic/effects/StunStars';
import { useSnowballStore } from '@/features/snowball/stores/useSnowballStore';
import { SnowballRef } from '@/core/traits/SnowballRef';
import { INITIAL_SNOWBALL_SCORE } from '@/features/snowball/score';
import { useItemEffectStore } from '@/features/items/stores/useItemEffectStore';
import { resetSnowPlayerMovementState } from '@/core/systems/updateSnowPlayerMovement';
import { resetTpsPlayerMovementState } from '@/core/systems/updateTpsPlayerMovement';
import { applyBodyScale, clampBodyScale } from '@/features/player/bodyScale';
import { useProgressionStore } from '@/features/progression/useProgressionStore';

const _playerFramePosition = new THREE.Vector3();
const _playerFrameDisplacement = new THREE.Vector3();
const _playerFrameUp = new THREE.Vector3();
const _standingScale = new THREE.Vector3(1, 1, 1);
const _proneScale = new THREE.Vector3(
  playerSettings.proneVisualScale.x,
  playerSettings.proneVisualScale.y,
  playerSettings.proneVisualScale.z,
);
const _visualOffset = new THREE.Vector3();
const _targetScale = new THREE.Vector3();
const PLAYER_SETUP_MAX_ATTEMPTS = 120;
const DEFAULT_PLAYER_POSITION: [number, number, number] = [0, 5, 0];
const MAX_DASH_EFFECT_SPEED = 22;

const Player = ({
  position = DEFAULT_PLAYER_POSITION,
  children,
  active = true,
  spawnSequence = 0,
  spawnPending = false,
}: {
  position?: [number, number, number];
  children?: ReactNode;
  active?: boolean;
  spawnSequence?: number;
  spawnPending?: boolean;
}) => {
  const kootaWorld = useWorld();
  const { world: rapierWorld } = useRapier();
  const rbRef = useRef<RapierRigidBody>(null!);
  const bodyColliderRef = useRef<ReturnType<RapierRigidBody['collider']> | null>(null);
  const sensorColliderRef = useRef<ReturnType<RapierRigidBody['collider']> | null>(null);
  const meshRef = useRef<THREE.Group>(null!);
  const weaponAnchorRef = useRef<THREE.Group>(null);
  const playerMaterialRef = useRef<MeshStandardNodeMaterial>(null);
  const playerRootRef = useRef<THREE.Group>(null!);
  const groupRef = useRef<THREE.Group>(null!);
  const respawnHandlerRef = useRef<RespawnPlayerHandler | null>(null);
  const positionRef = useRef(position);
  const previousFramePositionRef = useRef<THREE.Vector3 | null>(null);
  const smoothedPlayerSpeedRef = useRef(0);
  const animationMoveSpeedRef = useRef(0);
  const characterAnimationRef = useRef<Character | null>(null);

  const [readySequence, setReadySequence] = useState<number | null>(null);
  const spawnRevealReady = readySequence === spawnSequence && !spawnPending;
  const playerId = useNetworkStore(state => state.playerId);
  const roomId = useNetworkStore(state => state.roomId);
  const playerColors = useNetworkStore(state => state.playerColors);
  const playerColor = roomId && playerId ? getPlayerColor(playerId, playerColors) : DEFAULT_PLAYER_COLOR;
  const hasPlayerLight = useTimeStore(state => state.phase !== 'day');
  const isDead = usePlayerDeathStore(state => state.status === 'dead');
  const rootVisibilityRef = useRef(active && !spawnPending);
  useLayoutEffect(() => {
    rootVisibilityRef.current = active && !spawnPending;
  }, [active, spawnPending]);
  const isInvulnerable = useSnowballStore(state => state.invulnerableUntil > Date.now());
  const isSpawnProtected = useSpawnProtectionStore(state => Boolean(playerId && state.protectedPlayers[playerId]));
  const requestRespawn = useSpawnStore(state => state.requestRespawn);

  const prepareInvisibleReveal = useCallback(() => {
    const playerRoot = playerRootRef.current;
    const dissolveRoot = groupRef.current;
    if (!playerRoot || !dissolveRoot) {
      setReadySequence(spawnSequence);
      return;
    }

    return prepareInvisiblePlayerReveal(
      playerRoot,
      dissolveRoot,
      () => setReadySequence(spawnSequence),
      () => rootVisibilityRef.current,
    );
  }, [spawnSequence]);

  const isTransitionComplete = useLoadingStore(state => state.isTransitionComplete);
  const spawnIsReady = useLoadingStore(state => state.playerSpawnStatus === 'ready');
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
    endLoadingSegment('landing');
    endLoadingSegment('restore');
  }, [kootaWorld]);
  // 플레이어 입장 시 dissolve 효과로 등장
  useDissolveEntry(groupRef, {
    duration: 2.6,
    replayKey: spawnSequence,
    freq: 4.0,
    edgeIntensity: 2.0,
    enabled: active && spawnRevealReady,
    delay: 0,
    onReady: prepareInvisibleReveal,
    showWhenReady: false,
    disappearing: isDead,
    disappearDuration: 1.2,
    hideOnDisappear: false,
  });

  useEffect(() => {
    if (!active || spawnPending || !spawnIsReady || !isTransitionComplete) return;
    releasePlayerPhysics();
  }, [active, spawnPending, spawnIsReady, isTransitionComplete, releasePlayerPhysics]);

  useEffect(() => {
    rbRef.current?.setEnabled(!spawnPending);
    bodyColliderRef.current?.setEnabled(!isDead && !spawnPending);
    sensorColliderRef.current?.setEnabled(!isDead && !spawnPending);
  }, [isDead, spawnPending]);

  useEffect(() => {
    const collisionGroups = isInvulnerable
      ? COLLISION_GROUPS.PLAYER_INVULNERABLE
      : COLLISION_GROUPS.PLAYER;
    bodyColliderRef.current?.setCollisionGroups(collisionGroups);
    sensorColliderRef.current?.setCollisionGroups(collisionGroups);
  }, [isInvulnerable]);

  useEffect(() => {
    positionRef.current = position;
  }, [position]);

  useFrame((_, delta) => {
    if (spawnPending) return;
    if (playerMaterialRef.current) {
      playerMaterialRef.current.emissiveIntensity = THREE.MathUtils.damp(
        playerMaterialRef.current.emissiveIntensity,
        hasPlayerLight ? 0.12 : 0,
        2.5,
        delta,
      );
    }

    if (meshRef.current) {
      // 엎드리면 원격 플레이어와 같은 비율로 납작하게 눌린다
      const isProne = characterAnimationRef.current?.isProne ?? false;
      const postureAlpha = 1 - Math.exp(-delta * 14);
      _targetScale.copy(isProne ? _proneScale : _standingScale);
      _visualOffset.set(0, isProne ? playerSettings.proneVisualYOffset : 0, 0);
      applyBodyScale(_targetScale, _visualOffset, clampBodyScale(useProgressionStore.getState().snapshot.stats.bodyScale));
      meshRef.current.scale.lerp(_targetScale, postureAlpha);
      meshRef.current.position.lerp(_visualOffset, postureAlpha);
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
        _playerFrameUp.copy(_playerFramePosition).normalize();
        _playerFrameDisplacement.subVectors(_playerFramePosition, previousFramePositionRef.current);
        _playerFrameDisplacement.addScaledVector(_playerFrameUp, -_playerFrameDisplacement.dot(_playerFrameUp));
        animationMoveSpeedRef.current = THREE.MathUtils.damp(
          animationMoveSpeedRef.current,
          Math.min(_playerFrameDisplacement.length() / delta, MAX_DASH_EFFECT_SPEED),
          14,
          delta,
        );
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
  }, 1);

  useEffect(() => () => {
    dashSpeedLinesUniforms.playerSpeed.value = 0;
  }, []);

  // Once the rigid body's collider is ready, create the koota Character controller and spawn
  // the ECS player entity; retries across frames since the collider may not exist immediately.
  useEffect(() => {
    if (spawnPending || !rbRef.current || !rapierWorld) return;

    let playerEntity: ReturnType<typeof kootaWorld.spawn> | null = null;
    let ownedController: Character | null = null;
    let disposed = false;
    let setupAttempts = 0;
    const setupStartedAt = performance.now();
    const cleanupPlayer = () => {
      resetTpsPlayerMovementState();
      characterAnimationRef.current = null;
      if (respawnHandlerRef.current) {
        usePlayerDeathStore.getState().clearRespawnHandler(respawnHandlerRef.current);
        respawnHandlerRef.current = null;
      }
      bodyColliderRef.current = null;
      sensorColliderRef.current = null;
      try {
        playerEntity?.destroy();
      } finally {
        playerEntity = null;
        ownedController?.dispose();
        ownedController = null;
      }
    };

    // Attempts to create the controller + ECS entity once; returns true on success or when already done.
    const setupPlayer = () => {
      const setupScope = beginCpuSection('player:controller-and-ecs-setup');
      try {
        if (disposed || playerEntity) return true;
        if (!isColliderWorldReady(rapierWorld)) return false;
        const rawCollider = rbRef.current.collider(0);
        if (!rawCollider) return false;
        bodyColliderRef.current = rawCollider;
        sensorColliderRef.current = rbRef.current.collider(1);
        const collisionGroups = useSnowballStore.getState().invulnerableUntil > Date.now()
          ? COLLISION_GROUPS.PLAYER_INVULNERABLE
          : COLLISION_GROUPS.PLAYER;
        const collidersEnabled = usePlayerDeathStore.getState().status !== 'dead';
        bodyColliderRef.current.setEnabled(collidersEnabled);
        sensorColliderRef.current?.setEnabled(collidersEnabled);
        bodyColliderRef.current.setCollisionGroups(collisionGroups);
        sensorColliderRef.current?.setCollisionGroups(collisionGroups);

        const [x, y, z] = positionRef.current;
        const spawnPosition = { x, y, z };
        rbRef.current.setTranslation(spawnPosition, true);
        rbRef.current.setNextKinematicTranslation(spawnPosition);
        rbRef.current.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
        rbRef.current.setNextKinematicRotation({ x: 0, y: 0, z: 0, w: 1 });
        previousFramePositionRef.current = null;
        smoothedPlayerSpeedRef.current = 0;
        animationMoveSpeedRef.current = 0;
        meshRef.current?.scale.set(1, 1, 1);
        meshRef.current?.position.set(0, 0, 0);
        const controller = new Character(rapierWorld, rawCollider, rbRef.current);
        ownedController = controller;
        resetTpsPlayerMovementState();
        characterAnimationRef.current = controller;
        controller.visualObject = meshRef.current ?? null;
        controller.weaponAnchor = weaponAnchorRef.current ?? null;

        playerEntity = kootaWorld.spawn(
          IsPlayer(),
          CharacterRef(controller),
          ThreeRef(meshRef.current),
          ReceivesPlanetLightBounce(),
          WeaponRef(),
          ThrowableRef(),
        );
        // 리스폰으로 새로 만든 WeaponRef가 이전 생의 입력을 새 입력으로 오인하지 않도록 맞춘다
        const weapon = playerEntity.get(WeaponRef);
        const weaponInput = useWeaponInputStore.getState();
        if (weapon) {
          weapon.lastConsumedTriggerSeq = weaponInput.triggerPressSeq;
          weapon.lastConsumedReloadSeq = weaponInput.reloadPressSeq;
          weapon.lastConsumedSwitchSeq = weaponInput.switchWeaponRequestSeq;
        }
        resetBasicCameraState();

        const respawnHandler = () => {
          const [x, y, z] = positionRef.current;
          const nextPosition = { x, y, z };

          rbRef.current.setTranslation(nextPosition, true);
          rbRef.current.setNextKinematicTranslation(nextPosition);
          controller.verticalVelocity = 0;
          controller.knockbackVelocity.set(0, 0, 0);
          controller.targetTranslation = nextPosition;
          controller.currentUp.set(x, y, z).normalize();
          if (controller.currentUp.lengthSq() < 0.000001) controller.currentUp.set(0, 1, 0);
          controller.oldUp.copy(controller.currentUp);
          controller.planarForward.set(0, 0, -1);
          controller.resetPosture();
          previousFramePositionRef.current = null;
          smoothedPlayerSpeedRef.current = 0;
          animationMoveSpeedRef.current = 0;
          dashSpeedLinesUniforms.playerSpeed.value = 0;
          resetBasicCameraState();
          usePlayerStatsStore.getState().resetHealth();
          useSnowballStore.getState().resetLocalSnowball();
          useItemEffectStore.getState().reset();
          resetSnowPlayerMovementState();
          resetTpsPlayerMovementState();
          kootaWorld.query(SnowballRef).updateEach(([snowball]) => {
            snowball.setScore(INITIAL_SNOWBALL_SCORE);
            snowball.currentVelocity = 0;
            snowball.lastPosition = null;
            snowball.isAirborne = false;
            snowball.airVerticalVelocity = 0;
            snowball.isCollidingObstacle = false;
            snowball.isCollidingRemotePlayer = false;
            snowball.kineticEnergy = 0;
            snowball.lastDamage = 0;
            snowball.rigObstacleCollisionThisFrame = false;
            snowball.rigRemoteCollisionThisFrame = false;
            snowball.rigDamageCollisionThisFrame = false;
            snowball.rigImpactSpeed = 0;
            snowball.obstacleHitHandles.clear();
          });

          // Hold transforms until the new spawn point is ready: the server starts spawn protection
          // with the first transform it gets after the respawn, so it must come from there.
          useLoadingStore.getState().beginPlayerSpawn();
          requestRespawn();
          return true;
        };

        respawnHandlerRef.current = respawnHandler;
        usePlayerDeathStore.getState().setRespawnHandler(respawnHandler);
        useLoadingStore.getState().completePlayerSpawn();
        markLoading('player-spawn-ready');
        return true;
      } catch (e) {
        cleanupPlayer();
        console.error("물리 엔진 초기화 중 오류:", e);
        return false;
      } finally {
        endCpuSection(setupScope);
      }
    };

    // 콜라이더 준비 완료 또는 재시도 상한까지 플레이어 설정 반복
    const retrySetupPlayer = () => {
      if (!isColliderWorldReady(rapierWorld) && performance.now() - setupStartedAt < 24000) return false;
      if (setupPlayer()) return true;

      setupAttempts += 1;
      if (setupAttempts >= PLAYER_SETUP_MAX_ATTEMPTS) {
        cleanupPlayer();
        useLoadingStore.getState().failPlayerSpawn('캐릭터 준비를 완료하지 못했습니다. 다시 시도해 주세요.');
        console.error('[PlayerRenderer] Player collider was not ready; camera/player ECS setup was skipped.');
        return true;
      }

      return false;
    };

    const cancelSetupRetry = scheduleLoadingRetry(retrySetupPlayer);

    return () => {
      disposed = true;
      cancelSetupRetry();
      cleanupPlayer();
    };
  }, [kootaWorld, rapierWorld, requestRespawn, spawnSequence, spawnPending]);

  return (
    <>
      {/* 준비 단계와 게임 중 동일한 조명을 렌더 목록에 유지 */}
      <PlayerNightLight enabled={active && !isDead} bodyRef={rbRef} />
      <group ref={playerRootRef} name="local-player-visual" visible={active && !spawnPending} userData={{ loadingPrepared: spawnRevealReady, excludeFromRearView: true }}>
        <group ref={groupRef} name="local-player-dissolve" visible={spawnRevealReady}>
          <PlayerBiomeTracker />
          {spawnRevealReady && <PlayerMovementVFX enabled={active && !isDead} />}
          {spawnRevealReady && <PlayerWindEffect active={active && !isDead} />}
          <RigidBody
            ref={rbRef}
            type="kinematicPosition"
            position={position}
            colliders={false}
          >
            {/* 원격 눈덩이 충돌 핸들러의 로컬 플레이어 식별용 */}
            <CapsuleCollider
              args={[playerSettings.standingCollider.halfHeight, playerSettings.standingCollider.radius]}
              friction={playerSettings.colliderFriction}
              collisionGroups={isInvulnerable
                ? COLLISION_GROUPS.PLAYER_INVULNERABLE
                : COLLISION_GROUPS.PLAYER}
            />
            <CuboidCollider
              args={[0.5, 1.0, 0.5]}
              sensor
              collisionGroups={isInvulnerable
                ? COLLISION_GROUPS.PLAYER_INVULNERABLE
                : COLLISION_GROUPS.PLAYER}
            />
            <ProceduralPlayerModel
              appearance={useCharacterAppearanceStore.getState().appearance}
              hitPlayerId={playerId}
              rootRef={meshRef}
              primaryMaterialRef={playerMaterialRef}
              weaponAnchorRef={weaponAnchorRef}
              motionSpeedRef={smoothedPlayerSpeedRef}
              jumpMotionRef={characterAnimationRef}
              bodyColor={playerColor}
              isDead={isDead}
              animationKey={`${spawnSequence}:${position.join(':')}`}
              isInvulnerable={isInvulnerable || isSpawnProtected}
            />
            <StunStars playerId={playerId} />
          </RigidBody>
          {children}
        </group>
      </group>
    </>
  );
};

// Thin public wrapper around the local Player component.
export default function PlayerRenderer({
  position,
  children,
  active = true,
  spawnSequence = 0,
  spawnPending = false,
}: {
  position?: [number, number, number];
  children?: ReactNode;
  active?: boolean;
  spawnSequence?: number;
  spawnPending?: boolean;
}) {
  return <Player position={position} active={active} spawnSequence={spawnSequence} spawnPending={spawnPending}>{children}</Player>;
}
