import type { World } from "koota";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { useCharacterInputStore } from "@/features/player/stores/useCharacterInputStore";
import { playerSettings } from "@/features/player/constants";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { snowballSettings } from "@/features/snowball/constants";


const _moveVec = new THREE.Vector3();
const _camGaze = new THREE.Vector3();
const _rotationEuler = new THREE.Euler();
const _forward = new THREE.Vector3();
const _zero = new THREE.Vector3(0, 0, 0);
const _rotationMatrix = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();

// 눈덩이 물리량을 위한 모듈 스코프 상태 (싱글 플레이어 기준)
let currentVelocity = 0;
let currentTurnVelocity = 0;

export const updateSnowPlayerMovement = (world: World, delta: number) => {
  const inputs = useCharacterInputStore.getState();
  const snowballStore = useSnowballStore.getState();
  const currentRadius = snowballStore.radius;
  const isColliding = snowballStore.isColliding;

  // 1. 크기에 비례하여 회전 패널티 계산
  const radiusRange = snowballSettings.maxRadius - snowballSettings.initialRadius;
  const radiusProgress = Math.max(0, Math.min(1, (currentRadius - snowballSettings.initialRadius) / radiusRange));
  const radiusTurnPenalty = 0.5; // 눈덩이가 커질수록 방향 전환이 힘들어짐
  let turnMultiplier = 1.0 - (radiusProgress * radiusTurnPenalty);

  // 2. 속도에 비례하여 회전 패널티 추가 (고속 주행 시 회전 반경 확대)
  const speedTurnPenalty = Math.max(0.2, 1.0 - (currentVelocity / playerSettings.maxMovementSpeed) * 0.7);
  turnMultiplier *= speedTurnPenalty;

  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
    const turnInput = (inputs.left ? 1 : 0) - (inputs.right ? 1 : 0);
    const moveInput = (inputs.forward ? 1 : 0) - (inputs.backward ? 1 : 0);

    // --- 회전 로직 (관성 도입 - 조작을 불편하게 만듦) ---
    const targetTurnVelocity = turnInput * playerSettings.turnSpeed * turnMultiplier;
    
    if (turnInput !== 0) {
      // 회전 가속
      currentTurnVelocity += turnInput * playerSettings.turnAcceleration * delta;
      // 최대 회전 속도 제한
      if (Math.abs(currentTurnVelocity) > Math.abs(targetTurnVelocity)) {
        currentTurnVelocity = targetTurnVelocity;
      }
    } else {
      // 회전 감속 (관성으로 인해 바로 멈추지 않음)
      const decel = playerSettings.turnDeceleration || 4.0;
      if (currentTurnVelocity > 0) {
        currentTurnVelocity -= decel * delta;
        if (currentTurnVelocity < 0) currentTurnVelocity = 0;
      } else if (currentTurnVelocity < 0) {
        currentTurnVelocity += decel * delta;
        if (currentTurnVelocity > 0) currentTurnVelocity = 0;
      }
    }

    ctrl.steeringYaw += currentTurnVelocity * delta;
    _rotationEuler.set(0, ctrl.steeringYaw, 0, 'YXZ');
    
    // --- 이동 로직 (가속 및 감속) ---
    const maxSpeed = playerSettings.maxMovementSpeed;
    const baseAccel = 5.0;
    // 비선형 가속: 속도가 높을수록 가속도가 더 붙음 (Exponential feeling) - 가속 폭 소폭 하향
    const acceleration = baseAccel + (currentVelocity * 0.8); 
    const deceleration = 20.0;
    const brakeForce = 40.0; // S키(후진 키)는 강력한 브레이크로 동작

    // 충돌 시 즉시 감속 및 넉백 (기존 유지)
    if (isColliding && currentVelocity > 0.1) {
       currentVelocity = -2.0; // 살짝 튀어오름
    }

    let isAccelerating = moveInput > 0 && !isColliding;
    let isDecelerating = false;

    if (moveInput > 0 && !isColliding) {
      // 전진 가속
      if (currentVelocity < maxSpeed) {
        currentVelocity += acceleration * delta;
      }
      if (currentVelocity > maxSpeed) currentVelocity = maxSpeed;
    } else if (moveInput < 0) {
      // 후진 키 = 브레이크 (후진 기능 삭제)
      if (currentVelocity > 0) {
        currentVelocity -= brakeForce * delta;
        isDecelerating = true;
        if (currentVelocity < 0) currentVelocity = 0;
      }
    } else {
      // 자연 감속
      if (currentVelocity > 0) {
        currentVelocity -= deceleration * delta;
        isDecelerating = true;
        if (currentVelocity < 0) currentVelocity = 0;
      } else if (currentVelocity < 0) {
        // 넉백 후 자연 복구
        currentVelocity += deceleration * delta;
        if (currentVelocity > 0) currentVelocity = 0;
      }
    }

    // 스토어 상태 업데이트
    useSnowballStore.getState().setPhysicsState(
      isAccelerating, 
      isDecelerating && currentVelocity > 0.5
    );
    useSnowballStore.getState().setCurrentVelocity(currentVelocity);

    // 전진 벡터 계산 및 적용
    _moveVec.set(0, 0, -1).applyEuler(_rotationEuler);
    _moveVec.projectOnPlane(ctrl.up).normalize();

    const targetVelocity = _moveVec.multiplyScalar(currentVelocity * delta);

    // 카메라 및 캐릭터 방향 동기화
    _camGaze.set(0, 0, -1).applyEuler(_rotationEuler);
    _forward.copy(_camGaze);
    _forward.projectOnPlane(ctrl.up).normalize();

    _rotationMatrix.lookAt(_forward, _zero, ctrl.up);
    _targetQuat.setFromRotationMatrix(_rotationMatrix);

    ctrl.move(targetVelocity, delta, _targetQuat);
  });
};
