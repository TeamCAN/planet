import type { World } from "koota";
import * as THREE from "three";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { WeaponRef } from "@/core/traits/WeaponRef";
import { useCameraStore } from "@/features/camera/stores/useCameraStore";
import { useCharacterInputStore } from "@/features/player/stores/useCharacterInputStore";
import { playerSettings } from "@/features/player/constants";
import { applyMovementBurst, clearMovementBurst, startMovementBurst } from "@/features/player/movementBurst";
import { useProgressionStore } from "@/features/progression/useProgressionStore";
import { PATH_TUNING, pathRank } from "@/features/progression/catalog";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { frostSpeedMultiplier, localEffects, rushSpeedMultiplier } from "@/features/progression/skillReactions";
import { usePlayerDeathStore } from '@/features/player/death/stores/usePlayerDeathStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';

import { useTouchInputStore } from "@/features/player/stores/useTouchInputStore";

// 질주 본능 한 중첩의 이동 속도 증가분(서버 PlayerProgression.RUSH_SPEED_PER_STACK)
const RUSH_SPEED_PER_STACK = 0.04;

const _cameraForward = new THREE.Vector3();
const _cameraRight = new THREE.Vector3();
const _moveVec = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _zero = new THREE.Vector3(0, 0, 0);
const _rotationMatrix = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();
let _faceCameraUntil = 0;

// 점멸: Shift를 이 간격 안에 두 번 누르면 발동한다.
const BLINK_DOUBLE_TAP_MS = 280;
const BLINK_TRAVEL_MS = 90;
let _boostWasHeld = false;
let _lastBoostPressAt = -Infinity;
// 로켓 점프: Space를 연타하면 발밑을 터뜨려 높이 뛴다.
let _jumpWasHeld = false;
let _lastJumpPressAt = -Infinity;

export function resetTpsPlayerMovementState() {
  clearMovementBurst();
  useTouchInputStore.getState().consumeBlink();
  _faceCameraUntil = 0;
  _boostWasHeld = false;
  _lastBoostPressAt = -Infinity;
  _jumpWasHeld = false;
  _lastJumpPressAt = -Infinity;
}

usePlayerDeathStore.subscribe((state, previous) => {
  if (state.status === 'dead' && previous.status !== 'dead') resetTpsPlayerMovementState();
});
useSceneStore.subscribe((state, previous) => {
  if (state.currentScene !== previous.currentScene) resetTpsPlayerMovementState();
});

export const updateTpsPlayerMovement = (world: World, delta: number) => {
  const inputs = useCharacterInputStore.getState();
  const camera = useCameraStore.getState().basicCameraRef;
  const stats = useProgressionStore.getState().snapshot.stats;
  let isAiming = false;
  let triggerHeld = false;
  world.query(IsPlayer, WeaponRef).updateEach(([, weapon]) => {
    isAiming = weapon.isAiming;
    triggerHeld = weapon.triggerHeld;
  });
  // Hip fire also turns the body to the camera, so the carried weapon points where the shots go.
  const now = performance.now();
  if (triggerHeld) _faceCameraUntil = now + playerSettings.fireFacingHoldMs;
  const facesCamera = isAiming || now < _faceCameraUntil;

  const boostPressed = inputs.boost && !_boostWasHeld;
  _boostWasHeld = inputs.boost;
  const touchBlink = useTouchInputStore.getState().consumeBlink();
  let blinkRequested = touchBlink && stats.blinkDistance > 0
    && now >= useProgressionStore.getState().blinkReadyAt;
  if (boostPressed) {
    blinkRequested = blinkRequested || stats.blinkDistance > 0 && now - _lastBoostPressAt <= BLINK_DOUBLE_TAP_MS
      && now >= useProgressionStore.getState().blinkReadyAt;
    // 발동한 누름은 다음 연타의 첫 번째로 세지 않는다.
    _lastBoostPressAt = blinkRequested ? -Infinity : now;
  }

  const jumpPressed = inputs.up && !_jumpWasHeld;
  _jumpWasHeld = inputs.up;
  const progression = useProgressionStore.getState();
  const rocketJump = pathRank(progression.snapshot, "MASTER_RPG_JUMP");
  let rocketJumpRequested = false;
  if (jumpPressed) {
    rocketJumpRequested = rocketJump > 0 && now - _lastJumpPressAt <= PATH_TUNING.rocketJumpDoubleTapMs
      && now >= progression.rocketJumpReadyAt;
    _lastJumpPressAt = rocketJumpRequested ? -Infinity : now;
  }
  // 광폭 갈래가 발동한 동안 빨라진다.
  const frenzySpeed = now < progression.frenzyUntil
    ? 1 + PATH_TUNING.frenzySpeedBonus(pathRank(progression.snapshot, "MASTER_GATLING_FRENZY")) : 1;

  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
    const forwardInput = (inputs.forward ? 1 : 0) - (inputs.backward ? 1 : 0);
    const strafeInput = (inputs.right ? 1 : 0) - (inputs.left ? 1 : 0);
    ctrl.tryToggleProne(inputs.prone);
    const isSprinting = inputs.boost && forwardInput > 0 && !ctrl.isProne && !isAiming;

    if (camera) {
      camera.getWorldDirection(_cameraForward);
    } else {
      _cameraForward.copy(ctrl.planarForward);
    }

    _cameraForward.projectOnPlane(ctrl.up).normalize();
    if (_cameraForward.lengthSq() < 0.000001) {
      _cameraForward.copy(ctrl.planarForward).projectOnPlane(ctrl.up).normalize();
    }

    _cameraRight.crossVectors(_cameraForward, ctrl.up).normalize();
    _moveVec
      .copy(_cameraForward).multiplyScalar(forwardInput)
      .addScaledVector(_cameraRight, strafeInput);

    const isMoving = _moveVec.lengthSq() > 0.000001;
    if (isMoving) _moveVec.normalize();

    if (facesCamera) {
      // Aiming/firing locks the body to the camera heading, so WASD strafes/backpedals instead of turning.
      if (ctrl.planarForward.dot(_cameraForward) < -0.99) {
        ctrl.planarForward.copy(_cameraForward);
      } else {
        const turnAlpha = 1 - Math.exp(-delta * playerSettings.aimTurnLerpFactor);
        ctrl.planarForward.lerp(_cameraForward, turnAlpha).projectOnPlane(ctrl.up).normalize();
      }
    } else if (isMoving) {
      ctrl.planarForward.copy(_moveVec).projectOnPlane(ctrl.up).normalize();
    }
    _forward.copy(ctrl.planarForward).projectOnPlane(ctrl.up).normalize();

    if (_forward.lengthSq() < 0.000001) {
      _forward.copy(_cameraForward);
    }

    _rotationMatrix.lookAt(_forward, _zero, ctrl.up);
    _targetQuat.setFromRotationMatrix(_rotationMatrix);

    if (blinkRequested && !ctrl.isProne) {
      // 이동 입력이 있으면 그 방향으로, 없으면 바라보는 방향으로 점멸한다.
      startMovementBurst(isMoving ? _moveVec : _forward, stats.blinkDistance, BLINK_TRAVEL_MS);
      useProgressionStore.setState({ blinkReadyAt: now + stats.blinkCooldownMs });
    }

    const speed = playerSettings.movementSpeed
      * stats.moveSpeedMultiplier
      * frenzySpeed
      * rushSpeedMultiplier(now, RUSH_SPEED_PER_STACK)
      * frostSpeedMultiplier(now)
      * (isSprinting ? playerSettings.sprintMultiplier : 1)
      * (ctrl.isProne ? playerSettings.proneSpeedMultiplier : isAiming ? playerSettings.aimSpeedMultiplier : 1)
      * delta;
    ctrl.tryJump(inputs.up, playerSettings.jumpVelocity);
    // 폭발탄에 맞으면 위로 튕겨 오른다.
    if (localEffects.launchVelocity > 0) {
      ctrl.verticalVelocity = Math.max(ctrl.verticalVelocity, localEffects.launchVelocity);
      localEffects.launchVelocity = 0;
    }
    if (rocketJumpRequested && !ctrl.isProne) {
      // 폭발 피해와 재사용 시간은 서버가 정하고, 도약은 바로 몸에 적용한다.
      ctrl.verticalVelocity = PATH_TUNING.rocketJumpVelocity(rocketJump);
      useProgressionStore.setState({ rocketJumpReadyAt: now + 500 });
      useNetworkStore.getState().activateSkill?.("ROCKET_JUMP");
    }
    _moveVec.multiplyScalar(speed);
    applyMovementBurst(_moveVec, ctrl.up, delta);
    ctrl.move(_moveVec, delta, _targetQuat);
  });
};
