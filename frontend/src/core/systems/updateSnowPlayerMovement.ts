import type { World } from "koota";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { SnowballRef, type Snowball } from "@/core/traits/SnowballRef";
import { World as RapierWorld } from "@dimforge/rapier3d-compat";
import { useCharacterInputStore } from "@/features/player/stores/useCharacterInputStore";
import { usePlayerStatsStore } from "@/features/player/stores/usePlayerStatsStore";
import { playerSettings } from "@/features/player/constants";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { snowballSettings } from "@/features/snowball/constants";
import { useItemEffectStore } from "@/features/items/stores/useItemEffectStore";
import { useBiomeStore } from "@/features/biome/stores/useBiomeStore";
import { sound } from "@/features/audio/sound";
import {
  resolveSnowPushRigMovement,
  resolveSnowPushRigYaw,
} from "@/core/systems/snowPushRigSolver";


const _moveVec = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _zero = new THREE.Vector3(0, 0, 0);
const _rotationMatrix = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();
const _playerPosition = new THREE.Vector3();
const _iceMoveDirection = new THREE.Vector3();

const NORMAL_TURN_RATIO = 1;
const ICE_TURN_SLOWDOWN_RATIO = 0.3;
const ICE_TURN_SPEED_BONUS_RATIO = 0.3;
const ICE_INITIAL_TURN_RATIO = NORMAL_TURN_RATIO - ICE_TURN_SLOWDOWN_RATIO;
const ICE_MAX_TURN_RATIO = NORMAL_TURN_RATIO + ICE_TURN_SPEED_BONUS_RATIO;
const ICE_TURN_ACCELERATION_SECONDS = 1;
const ICE_TURN_COAST_SECONDS = 2;
const BASE_DIRECTION_RESPONSE = 8;

let currentVelocity = 0;
let iceTurnHeldSeconds = 0;
let iceYawVelocity = 0;
let iceReverseDirection = 0;
let previousTurnInput = 0;
let wasOnIce = false;
let hasIceMoveDirection = false;
let dashTimer = 0;
let dashCooldownTimer = 0;
let preDashVelocity = 0;
let wasDashPressed = false;
let dashImpactPending = false;

export const isSnowDashAttackActive = () => dashTimer > 0 || dashImpactPending;

export const cancelSnowDashForStun = () => {
  if (dashTimer > 0) dashCooldownTimer = playerSettings.dash.cooldown;
  dashTimer = 0;
  dashImpactPending = false;
  currentVelocity = 0;
  preDashVelocity = 0;
  hasIceMoveDirection = false;
  iceTurnHeldSeconds = 0;
  iceYawVelocity = 0;
  iceReverseDirection = 0;
  previousTurnInput = 0;
  usePlayerStatsStore.getState().setDashState(false, false, Math.max(0, dashCooldownTimer));
};

export const updateSnowPlayerMovement = (world: World, rapierWorld: RapierWorld, delta: number) => {
  const inputs = useCharacterInputStore.getState();
  dashImpactPending = false;

  // ── Dash edge-detection ──────────────────────────────────────────────────
  const dashJustPressed = inputs.boost && !wasDashPressed;
  wasDashPressed = inputs.boost;

  const wasDashing = dashTimer > 0;
  const dashVelocityBeforeTick = currentVelocity;
  if (dashTimer > 0) dashTimer -= delta;
  if (dashCooldownTimer > 0) dashCooldownTimer -= delta;

  // 대시 종료 시 이전 속도 복원 및 쿨다운 시작
  if (wasDashing && dashTimer <= 0) {
    dashImpactPending = true;
    currentVelocity = preDashVelocity;
    dashCooldownTimer = playerSettings.dash.cooldown;
  }

  const canDash = dashTimer <= 0 && dashCooldownTimer <= 0;

  if (dashJustPressed && canDash) {
    void sound.play("dashBoost", { volume: 0.7 });
    dashTimer = playerSettings.dash.duration;
    // 대시 시작 전 속도 저장
    preDashVelocity = currentVelocity;
    // 즉시 속도 증가
    currentVelocity = playerSettings.maxMovementSpeed * playerSettings.dash.speedMultiplier;
  }

  let currentRadius = snowballSettings.initialRadius;
  let isCollidingObstacle = false;
  let isCollidingRemotePlayer = false;
  let activeSnowball: Snowball | null = null;
  let collisionImpactSpeed = 0;

  world.query(SnowballRef).updateEach(([snowball]) => {
    currentRadius = snowball.radius;
    isCollidingObstacle = snowball.isCollidingObstacle;
    isCollidingRemotePlayer = snowball.isCollidingRemotePlayer;
    activeSnowball = snowball;
  });

  // 충돌 시 남은 대시 속도와 타이머 종료
  if ((dashTimer > 0 || wasDashing) && (isCollidingObstacle || isCollidingRemotePlayer)) {
    if (isCollidingRemotePlayer) dashImpactPending = true;
    collisionImpactSpeed = Math.abs(wasDashing ? dashVelocityBeforeTick : currentVelocity);
    dashTimer = 0;
    currentVelocity = 0;
    preDashVelocity = 0;
    dashCooldownTimer = playerSettings.dash.cooldown;
  }

  const isDashing = dashTimer > 0;

  usePlayerStatsStore.getState().setDashState(
    isDashing,
    isDashing,
    Math.max(0, dashCooldownTimer),
  );
  // ────────────────────────────────────────────────────────────────────────

  // 장애물과 원격 플레이어 충돌 모두 이동 차단
  const isBlocked = isCollidingObstacle || isCollidingRemotePlayer;

  const { speedBonus, freeTurnActive } = useItemEffectStore.getState();
  const { speedMultiplier, frictionMultiplier, isIce } = useBiomeStore.getState();

  const radiusRange = snowballSettings.maxRadius - snowballSettings.initialRadius;
  const radiusProgress = Math.max(0, Math.min(1, (currentRadius - snowballSettings.initialRadius) / radiusRange));

  // FREE_TURN item: instant response with no radius/speed penalty
  let turnMultiplier: number;
  if (freeTurnActive) {
    turnMultiplier = 1.0;
  } else {
    const radiusTurnPenalty = 0.5;
    turnMultiplier = 1.0 - (radiusProgress * radiusTurnPenalty);
    if (!isIce) {
      const speedTurnPenalty = Math.max(0.2, 1.0 - (currentVelocity / playerSettings.maxMovementSpeed) * 0.7);
      turnMultiplier *= speedTurnPenalty;
    }
  }

  let frameIsAccelerating = false;
  let frameIsDecelerating = false;

  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
    const turnInput = (inputs.left ? 1 : 0) - (inputs.right ? 1 : 0);
    const moveInput = (inputs.forward ? 1 : 0) - (inputs.backward ? 1 : 0);
    if (!isIce || !turnInput || turnInput !== previousTurnInput || !wasOnIce || freeTurnActive) {
      iceTurnHeldSeconds = 0;
    }
    if (!isIce || !turnInput || freeTurnActive) {
      iceReverseDirection = 0;
    } else if (turnInput !== previousTurnInput || !wasOnIce) {
      iceReverseDirection = iceYawVelocity * turnInput < 0 ? turnInput : 0;
    }
    let requestedYaw = turnInput * playerSettings.turnSpeed * turnMultiplier * delta;
    if (isIce && !freeTurnActive) {
      const turnBaseSpeed = playerSettings.turnSpeed * turnMultiplier;
      const maxTurnSpeed = turnBaseSpeed * ICE_MAX_TURN_RATIO;
      const coastDeceleration = maxTurnSpeed / ICE_TURN_COAST_SECONDS;
      if (turnInput && iceReverseDirection === turnInput) {
        const reverseAcceleration = maxTurnSpeed / ICE_TURN_ACCELERATION_SECONDS;
        const opposingDeceleration = coastDeceleration + reverseAcceleration;
        if (iceYawVelocity * turnInput < 0) {
          const timeToZero = Math.abs(iceYawVelocity) / opposingDeceleration;
          iceYawVelocity = delta < timeToZero
            ? iceYawVelocity + turnInput * opposingDeceleration * delta
            : turnInput * Math.min(maxTurnSpeed, reverseAcceleration * (delta - timeToZero));
        } else {
          iceYawVelocity = turnInput * Math.min(maxTurnSpeed, Math.abs(iceYawVelocity) + reverseAcceleration * delta);
        }
      } else if (turnInput) {
        const turnProgress = Math.min(1, iceTurnHeldSeconds / ICE_TURN_ACCELERATION_SECONDS);
        const turnRatio = ICE_INITIAL_TURN_RATIO + (ICE_MAX_TURN_RATIO - ICE_INITIAL_TURN_RATIO) * turnProgress;
        iceYawVelocity = turnInput * Math.min(
          maxTurnSpeed,
          Math.max(Math.abs(iceYawVelocity), turnBaseSpeed * turnRatio),
        );
        iceTurnHeldSeconds = Math.min(ICE_TURN_ACCELERATION_SECONDS, iceTurnHeldSeconds + delta);
      } else {
        iceYawVelocity -= Math.sign(iceYawVelocity) * Math.min(Math.abs(iceYawVelocity), coastDeceleration * delta);
      }
      requestedYaw = iceYawVelocity * delta;
    } else {
      iceYawVelocity = 0;
    }
    previousTurnInput = turnInput;
    wasOnIce = isIce;
    ctrl.tryToggleProne(inputs.prone);
    const playerTranslation = ctrl.position;
    _playerPosition.set(playerTranslation.x, playerTranslation.y, playerTranslation.z);

    const allowedYaw = activeSnowball
      ? resolveSnowPushRigYaw(
        rapierWorld,
        activeSnowball,
        _playerPosition,
        ctrl.up,
        ctrl.planarForward,
        requestedYaw,
      )
      : requestedYaw;
    if (isIce && !turnInput && delta > 0) iceYawVelocity = allowedYaw / delta;
    ctrl.planarForward.applyAxisAngle(ctrl.up, allowedYaw).normalize();

    ctrl.planarForward.projectOnPlane(ctrl.up).normalize();
    if (ctrl.planarForward.lengthSq() < 0.000001) {
      ctrl.planarForward.set(0, 0, -1).projectOnPlane(ctrl.up).normalize();
    }

    const baseMaxSpeed = isDashing
      ? playerSettings.maxMovementSpeed * playerSettings.dash.speedMultiplier
      : playerSettings.maxMovementSpeed
        * (ctrl.isProne ? playerSettings.proneSpeedMultiplier : 1);
    const maxSpeed = (baseMaxSpeed + speedBonus) * speedMultiplier;
    const baseAccel = 5.0;
    const acceleration = baseAccel + (currentVelocity * 0.8);
    const deceleration = 20.0 * frictionMultiplier;
    const brakeForce = 40.0 * frictionMultiplier;

    // 장애물 및 원격 플레이어 충돌 시 전진 속도 반전
    if (isBlocked && currentVelocity > 0.1) {
      currentVelocity = -2.0;
    }

    let isAccelerating = moveInput > 0 && !isBlocked;
    let isDecelerating = false;

    if (isDashing && !isBlocked) {
      // 대쉬 중에는 현재 속도를 maxSpeed 한도로 유지 (입력 없어도 감속 안 함)
      if (currentVelocity < maxSpeed) {
        currentVelocity += acceleration * delta;
      }
      else currentVelocity = maxSpeed;
      isAccelerating = true;
    } else if (moveInput > 0 && !isBlocked) {
      if (currentVelocity < maxSpeed) {
        currentVelocity += acceleration * delta;
        if (currentVelocity > maxSpeed) currentVelocity = maxSpeed;
      }
    } else if (moveInput < 0) {
      if (currentVelocity > 0) {
        currentVelocity -= brakeForce * delta;
        isDecelerating = true;
        if (currentVelocity < 0) currentVelocity = 0;
      }
    } else {
      if (currentVelocity > 0) {
        currentVelocity -= deceleration * delta;
        isDecelerating = true;
        if (currentVelocity < 0) currentVelocity = 0;
      } else if (currentVelocity < 0) {
        currentVelocity += deceleration * delta;
        if (currentVelocity > 0) currentVelocity = 0;
      }
    }

    frameIsAccelerating = isAccelerating;
    frameIsDecelerating = isDecelerating && currentVelocity > 0.5;

    if (isIce) {
      if (!hasIceMoveDirection || currentVelocity === 0) {
        _iceMoveDirection.copy(ctrl.planarForward);
        hasIceMoveDirection = true;
      } else if ((moveInput > 0 && !isBlocked) || (isDashing && !isBlocked)) {
        // ICE 이동 중에는 진행 방향이 회전 방향을 뒤따르도록 보간
        const response = 1 - Math.exp(-BASE_DIRECTION_RESPONSE * frictionMultiplier * delta);
        _iceMoveDirection.lerp(ctrl.planarForward, response).projectOnPlane(ctrl.up).normalize();
      }
      _moveVec.copy(_iceMoveDirection).projectOnPlane(ctrl.up).normalize();
    } else {
      hasIceMoveDirection = false;
      _moveVec.copy(ctrl.planarForward);
    }

    let targetVelocity = _moveVec.multiplyScalar(currentVelocity * delta);
    if (activeSnowball) {
      targetVelocity = resolveSnowPushRigMovement(
        rapierWorld,
        activeSnowball,
        _playerPosition,
        ctrl.planarForward,
        targetVelocity,
        delta,
      );
    }

    _forward.copy(ctrl.planarForward).projectOnPlane(ctrl.up).normalize();
    if (_forward.lengthSq() < 0.000001) {
      _forward.set(0, 0, -1).projectOnPlane(ctrl.up).normalize();
    }

    _rotationMatrix.lookAt(_forward, _zero, ctrl.up);
    _targetQuat.setFromRotationMatrix(_rotationMatrix);

    const wasGrounded = ctrl.isGrounded;
    const verticalVelocityBeforeJump = ctrl.verticalVelocity;
    ctrl.tryJump(inputs.up, playerSettings.jumpVelocity);
    if (inputs.up && wasGrounded && ctrl.verticalVelocity === playerSettings.jumpVelocity
      && ctrl.verticalVelocity !== verticalVelocityBeforeJump) {
      void sound.play("jump", { volume: 0.65 });
    }
    ctrl.move(targetVelocity, delta, _targetQuat);
  });

  world.query(SnowballRef).updateEach(([snowball]) => {
    snowball.currentVelocity = collisionImpactSpeed || currentVelocity;
  });

  useSnowballStore.getState().setPhysicsState(frameIsAccelerating, frameIsDecelerating);
};
