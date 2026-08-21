import type { World } from "koota";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { useCharacterInputStore } from "@/features/player/stores/useCharacterInputStore";
import { usePlayerStatsStore } from "@/features/player/stores/usePlayerStatsStore";
import { playerSettings } from "@/features/player/constants";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { snowballSettings } from "@/features/snowball/constants";
import { useItemEffectStore } from "@/features/items/stores/useItemEffectStore";
import { useBiomeStore } from "@/features/biome/stores/useBiomeStore";


const _moveVec = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _zero = new THREE.Vector3(0, 0, 0);
const _rotationMatrix = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();

let currentVelocity = 0;
let currentTurnVelocity = 0;
let dashTimer = 0;
let dashCooldownTimer = 0;
let preDashVelocity = 0;
let wasDashPressed = false;

export const updateSnowPlayerMovement = (world: World, delta: number) => {
  const inputs = useCharacterInputStore.getState();

  // ── Dash edge-detection ──────────────────────────────────────────────────
  const dashJustPressed = inputs.dash && !wasDashPressed;
  wasDashPressed = inputs.dash;

  const wasDashing = dashTimer > 0;
  if (dashTimer > 0) dashTimer -= delta;
  if (dashCooldownTimer > 0) dashCooldownTimer -= delta;

  // If the dash just ended, restore the pre-dash velocity
  if (wasDashing && dashTimer <= 0) {
    currentVelocity = preDashVelocity;
  }

  const canDash = dashTimer <= 0 && dashCooldownTimer <= 0;

  if (dashJustPressed && canDash) {
    dashTimer = playerSettings.dash.duration;
    dashCooldownTimer = playerSettings.dash.cooldown;
    // Save the velocity before the dash starts
    preDashVelocity = currentVelocity;
    // Instant speed boost
    currentVelocity = playerSettings.maxMovementSpeed * playerSettings.dash.speedMultiplier;
  }

  const isDashing = dashTimer > 0;

  usePlayerStatsStore.getState().setDashState(
    isDashing,
    isDashing,
    Math.max(0, dashCooldownTimer),
  );
  // ────────────────────────────────────────────────────────────────────────

  let currentRadius = snowballSettings.initialRadius;
  let isCollidingObstacle = false;
  let isCollidingRemotePlayer = false;

  world.query(SnowballRef).updateEach(([snowball]) => {
    currentRadius = snowball.radius;
    isCollidingObstacle = snowball.isCollidingObstacle;
    isCollidingRemotePlayer = snowball.isCollidingRemotePlayer;
  });

  // 장애물 충돌은 대쉬 여부와 무관하게 항상 막힘. 원격 플레이어 충돌은 대쉬 중일 때만 무시(통과)한다.
  const isBlocked = isCollidingObstacle || (isCollidingRemotePlayer && !isDashing);

  const { speedBonus, freeTurnActive } = useItemEffectStore.getState();
  const { speedMultiplier, frictionMultiplier } = useBiomeStore.getState();

  const radiusRange = snowballSettings.maxRadius - snowballSettings.initialRadius;
  const radiusProgress = Math.max(0, Math.min(1, (currentRadius - snowballSettings.initialRadius) / radiusRange));

  // FREE_TURN item: instant response with no radius/speed penalty
  let turnMultiplier: number;
  if (freeTurnActive) {
    turnMultiplier = 1.0;
  } else {
    const radiusTurnPenalty = 0.5;
    turnMultiplier = 1.0 - (radiusProgress * radiusTurnPenalty);
    const speedTurnPenalty = Math.max(0.2, 1.0 - (currentVelocity / playerSettings.maxMovementSpeed) * 0.7);
    turnMultiplier *= speedTurnPenalty;
    turnMultiplier *= frictionMultiplier;
  }

  let frameIsAccelerating = false;
  let frameIsDecelerating = false;

  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
    const turnInput = (inputs.left ? 1 : 0) - (inputs.right ? 1 : 0);
    const moveInput = (inputs.forward ? 1 : 0) - (inputs.backward ? 1 : 0);
    ctrl.tryToggleProne(inputs.prone);
    const isSprinting = inputs.sprint && moveInput > 0 && !ctrl.isProne && !isDashing;

    if (freeTurnActive) {
      // Instant response with no acceleration/deceleration (same approach as updateDefaultPlayerMovement)
      currentTurnVelocity = 0;
      ctrl.planarForward.applyAxisAngle(ctrl.up, turnInput * playerSettings.turnSpeed * delta).normalize();
    } else {
      const targetTurnVelocity = turnInput * playerSettings.turnSpeed * turnMultiplier;

      if (turnInput !== 0) {
        currentTurnVelocity += turnInput * playerSettings.turnAcceleration * delta;
        if (Math.abs(currentTurnVelocity) > Math.abs(targetTurnVelocity)) {
          currentTurnVelocity = targetTurnVelocity;
        }
      } else {
        const decel = playerSettings.turnDeceleration || 4.0;
        if (currentTurnVelocity > 0) {
          currentTurnVelocity -= decel * delta;
          if (currentTurnVelocity < 0) currentTurnVelocity = 0;
        } else if (currentTurnVelocity < 0) {
          currentTurnVelocity += decel * delta;
          if (currentTurnVelocity > 0) currentTurnVelocity = 0;
        }
      }

      ctrl.planarForward.applyAxisAngle(ctrl.up, currentTurnVelocity * delta).normalize();
    }

    ctrl.planarForward.projectOnPlane(ctrl.up).normalize();
    if (ctrl.planarForward.lengthSq() < 0.000001) {
      ctrl.planarForward.set(0, 0, -1).projectOnPlane(ctrl.up).normalize();
    }

    const baseMaxSpeed = isDashing
      ? playerSettings.maxMovementSpeed * playerSettings.dash.speedMultiplier
      : playerSettings.maxMovementSpeed
        * (isSprinting ? playerSettings.sprintMultiplier : 1)
        * (ctrl.isProne ? playerSettings.proneSpeedMultiplier : 1);
    const maxSpeed = (baseMaxSpeed + speedBonus) * speedMultiplier;
    const baseAccel = 5.0;
    const acceleration = baseAccel + (currentVelocity * 0.8);
    const deceleration = 20.0 * frictionMultiplier;
    const brakeForce = 40.0 * frictionMultiplier;

    // 장애물 충돌은 대쉬 여부와 무관하게 항상 넉백 적용.
    // 원격 플레이어 충돌은 isBlocked에 이미 대쉬 예외가 반영되어 있어 별도 분기가 필요 없다.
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

    _moveVec.copy(ctrl.planarForward);

    const targetVelocity = _moveVec.multiplyScalar(currentVelocity * delta);

    _forward.copy(ctrl.planarForward).projectOnPlane(ctrl.up).normalize();
    if (_forward.lengthSq() < 0.000001) {
      _forward.set(0, 0, -1).projectOnPlane(ctrl.up).normalize();
    }

    _rotationMatrix.lookAt(_forward, _zero, ctrl.up);
    _targetQuat.setFromRotationMatrix(_rotationMatrix);

    ctrl.tryJump(inputs.up, playerSettings.jumpVelocity);
    ctrl.move(targetVelocity, delta, _targetQuat, isDashing);
  });

  world.query(SnowballRef).updateEach(([snowball]) => {
    snowball.currentVelocity = currentVelocity;
  });

  useSnowballStore.getState().setPhysicsState(frameIsAccelerating, frameIsDecelerating);
};
