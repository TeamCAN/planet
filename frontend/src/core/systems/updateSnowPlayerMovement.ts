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
import { INITIAL_SNOWBALL_SCORE } from "@/features/snowball/score";
import { useItemEffectStore } from "@/features/items/stores/useItemEffectStore";
import { HANDLING_RELIEF } from "@/features/items/constants";
import { useBiomeStore } from "@/features/biome/stores/useBiomeStore";
import { sound } from "@/features/audio/sound";
import { COLLISION_GROUPS } from "@/global/constants";
import {
  resolveSnowPushRigMovement,
  resolveSnowPushRigYaw,
} from "@/core/systems/snowPushRigSolver";


// 조작 페널티 기본 계수. 눈덩이 점수가 높을수록 둔해진다.
//
// 진행도 1 지점에서 정확히 아래 비율만큼 깎이고, 그 위로는 같은 기울기로 계속 무거워지는
// 쌍곡선을 쓴다(radiusHandlingMultiplier). 진행도는 handlingProgress가 점수에서 뽑으며
// HANDLING_SATURATION_SCORE에서 멈추므로, 최종 조작감은 축별 *_MAX_PROGRESS가 정한다.
// HANDLING 아이템은 이 값들을 끄는 게 아니라 HANDLING_RELIEF만큼 완화한다.
const TURN_RADIUS_PENALTY = 0.45; // 진행도 1에서 회전 -45%
const ACCEL_RADIUS_PENALTY = 0.4; // 진행도 1에서 가속 -40% (속도가 늦게 붙는다)
const BRAKE_RADIUS_PENALTY = 0.35; // 진행도 1에서 제동 -35% (관성이 커서 잘 안 멈춘다)

/**
 * 진행도(progress)가 1일 때 정확히 `1 - penalty`가 되고, 더 커지면 같은 기울기로 계속
 * 둔해지는 배수. 점근적으로 0에 다가가되 도달하지는 않는다.
 */
function radiusHandlingMultiplier(progress: number, penalty: number): number {
  if (!(penalty > 0)) return 1;
  const safePenalty = Math.min(penalty, 0.95);
  return 1 / (1 + Math.max(0, progress) * (safePenalty / (1 - safePenalty)));
}

// 페널티가 끝까지 차오르는 점수. 여기를 넘기면 아무리 키워도 조작감이 더 나빠지지 않는다.
const HANDLING_SATURATION_SCORE = 1500;

// 포화 지점에서 각 축이 도달하는 진행도. 값이 클수록 최종 조작감이 무겁다.
const TURN_MAX_PROGRESS = 2;
const ACCEL_MAX_PROGRESS = 4;
const BRAKE_MAX_PROGRESS = 6;

/**
 * 점수를 조작 페널티 진행도로 변환한다.
 *
 * 예전에는 반지름 기반 growthRatio를 그대로 썼는데, 점수→반지름이 지수 곡선이라 진행도가
 * 저점수에서 순식간에 차오르고(= 기준 크기 근처에서 이미 최대) 고점수에서는 10, 40까지
 * 치솟아 배수가 0.02에 눌어붙었다. 페널티 계수를 몇 % 손대도 체감이 안 바뀌던 이유다.
 * 지금은 점수에 선형인 진행도를 쓰고 HANDLING_SATURATION_SCORE에서 끊는다. 성장 내내
 * 고르게 무거워지다가 그 지점에서 딱 멈춘다.
 */
function handlingProgress(score: number, maxProgress: number): number {
  const range = HANDLING_SATURATION_SCORE - INITIAL_SNOWBALL_SCORE;
  const normalized = (score - INITIAL_SNOWBALL_SCORE) / range;
  return maxProgress * Math.min(1, Math.max(0, normalized));
}

// 회전은 크기와 별개로 현재 속도에도 반응한다.
const TURN_SPEED_PENALTY = 0.7;
const TURN_SPEED_PENALTY_FLOOR = 0.3;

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

export const resetSnowPlayerMovementState = () => {
  currentVelocity = 0;
  iceTurnHeldSeconds = 0;
  iceYawVelocity = 0;
  iceReverseDirection = 0;
  previousTurnInput = 0;
  wasOnIce = false;
  hasIceMoveDirection = false;
  _iceMoveDirection.set(0, 0, 0);
  dashTimer = 0;
  dashCooldownTimer = 0;
  preDashVelocity = 0;
  wasDashPressed = false;
  dashImpactPending = false;
  usePlayerStatsStore.getState().setDashState(false, false, 0);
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
    dashTimer = playerSettings.dash.duration;
    // 대시 시작 전 속도 저장
    preDashVelocity = currentVelocity;
    // 즉시 속도 증가
    currentVelocity = playerSettings.maxMovementSpeed * playerSettings.dash.speedMultiplier;
  }

  let currentScore = INITIAL_SNOWBALL_SCORE;
  let isCollidingObstacle = false;
  let isCollidingRemotePlayer = false;
  let activeSnowball: Snowball | null = null;
  let collisionImpactSpeed = 0;

  world.query(SnowballRef).updateEach(([snowball]) => {
    currentScore = snowball.score;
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

  const { speedBoostMultiplier, handlingActive } = useItemEffectStore.getState();
  const { speedMultiplier, frictionMultiplier, isIce } = useBiomeStore.getState();


  // HANDLING 아이템은 크기 축과 속도 축을 모두 완화한다. 아이템을 든 큰 눈덩이가 맨몸 작은
  // 눈덩이보다 잘 도는 것은 의도된 동작이다(그게 이 아이템의 목적). 마찰은 건드리지 않는다.
  const relief = handlingActive ? HANDLING_RELIEF : null;
  const radiusTurnPenalty = TURN_RADIUS_PENALTY + (relief?.radiusPenalty ?? 0);
  const radiusAccelPenalty = ACCEL_RADIUS_PENALTY + (relief?.accelPenalty ?? 0);
  const radiusBrakePenalty = BRAKE_RADIUS_PENALTY + (relief?.brakePenalty ?? 0);
  const speedTurnPenalty = TURN_SPEED_PENALTY + (relief?.speedPenalty ?? 0);
  const speedTurnPenaltyFloor = TURN_SPEED_PENALTY_FLOOR + (relief?.speedPenaltyFloor ?? 0);

  let turnMultiplier = radiusHandlingMultiplier(
    handlingProgress(currentScore, TURN_MAX_PROGRESS),
    radiusTurnPenalty,
  );
  // 얼음에서는 별도 회전 관성을 사용하고 이동·제동에 바이옴 마찰 적용
  if (!isIce) {
    turnMultiplier *= Math.max(
      speedTurnPenaltyFloor,
      1.0 - (currentVelocity / playerSettings.maxMovementSpeed) * speedTurnPenalty,
    );
    turnMultiplier *= frictionMultiplier;
  }

  // 크기가 붙는 만큼 가속은 굼떠지고 제동 거리는 길어진다.
  const accelMultiplier = radiusHandlingMultiplier(
    handlingProgress(currentScore, ACCEL_MAX_PROGRESS),
    radiusAccelPenalty,
  );
  const brakeMultiplier = radiusHandlingMultiplier(
    handlingProgress(currentScore, BRAKE_MAX_PROGRESS),
    radiusBrakePenalty,
  );

  let frameIsAccelerating = false;
  let frameIsDecelerating = false;

  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
    const turnInput = (inputs.left ? 1 : 0) - (inputs.right ? 1 : 0);
    const moveInput = (inputs.forward ? 1 : 0) - (inputs.backward ? 1 : 0);
    if (!isIce || !turnInput || turnInput !== previousTurnInput || !wasOnIce) {
      iceTurnHeldSeconds = 0;
    }
    if (!isIce || !turnInput) {
      iceReverseDirection = 0;
    } else if (turnInput !== previousTurnInput || !wasOnIce) {
      iceReverseDirection = iceYawVelocity * turnInput < 0 ? turnInput : 0;
    }
    let requestedYaw = turnInput * playerSettings.turnSpeed * turnMultiplier * delta;
    if (isIce) {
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
    const maxSpeed = baseMaxSpeed * speedBoostMultiplier * speedMultiplier;
    const baseAccel = 5.0;
    const acceleration = (baseAccel + (currentVelocity * 0.8)) * accelMultiplier;
    const deceleration = 20.0 * frictionMultiplier * brakeMultiplier;
    const brakeForce = 40.0 * frictionMultiplier * brakeMultiplier;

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
    const movementGroups = isDashing
      ? ctrl.collider.collisionGroups() & ~((COLLISION_GROUPS.REMOTE_SNOWBALL >>> 16) & 0xffff)
      : undefined;
    ctrl.move(targetVelocity, delta, _targetQuat, movementGroups);
  });

  world.query(SnowballRef).updateEach(([snowball]) => {
    snowball.currentVelocity = collisionImpactSpeed || currentVelocity;
  });

  useSnowballStore.getState().setPhysicsState(frameIsAccelerating, frameIsDecelerating);
};
