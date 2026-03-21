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

export const updateSnowPlayerMovement = (world: World, delta: number) => {
  const inputs = useCharacterInputStore.getState();
  const snowballStore = useSnowballStore.getState();
  const currentRadius = snowballStore.radius;
  const baseSpeed = snowballStore.movementSpeed;
  const isColliding = snowballStore.isColliding;

  // 크기에 비례하여 이동 속도와 회전 속도를 감소시킵니다.
  const radiusRange = snowballSettings.maxRadius - snowballSettings.initialRadius;
  const currentProgress = Math.max(0, Math.min(1, (currentRadius - snowballSettings.initialRadius) / radiusRange));
  
  // 페널티 비율 계산 (0.0은 페널티 없음, 1.0은 최대 페널티)
  const maxPenalty = 0.6; // 최대 크기일 때 최고 속도 60% 감소 
  const turnPenalty = 0.85; // 눈덩이가 커질수록 방향 전환은 훨씬 더 안됨 (최대 85% 감소)
  const speedMultiplier = 1.0 - (currentProgress * maxPenalty);
  const turnMultiplier = 1.0 - (currentProgress * turnPenalty); 

  world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
    const turnInput = (inputs.left ? 1 : 0) - (inputs.right ? 1 : 0);
    const moveInput = (inputs.forward ? 1 : 0) - (inputs.backward ? 1 : 0);

    // 1. 회전 로직 (페널티 적용)
    if (turnInput !== 0) {
      ctrl.steeringYaw += turnInput * playerSettings.turnSpeed * turnMultiplier * delta;
    }

    const finalYaw = ctrl.steeringYaw;
    _rotationEuler.set(0, finalYaw, 0, 'YXZ');
    
    // 2. 가속 및 감속 로직 (관성)
    const maxSpeed = baseSpeed * speedMultiplier;
    const acceleration = 10.0 * speedMultiplier; // 무거울수록 가속도 느림
    const deceleration = 25.0; // 감속 폭 크게

    // --- 충돌시 넉백 로직 ---
    if (isColliding && currentVelocity > -1.0) {
       currentVelocity = -3.0; // 즉시 뒤로 튕김
    }

    // 파티클 시스템 등을 위해 가속/감속 상태 노출용 변수 
    let isAccelerating = moveInput > 0 && !isColliding;
    let isDecelerating = false;

    if (moveInput > 0 && turnInput === 0 && !isColliding) {
      // 순수 직진일 때만 가속 (방향 전환 중엔 가속 불가 / 충돌 중엔 가속 불가)
      if (currentVelocity < maxSpeed) {
         currentVelocity += acceleration * delta;
      }
      if (currentVelocity > maxSpeed) currentVelocity = maxSpeed;
    } else if (moveInput < 0) {
      // 후진 시 (감속 또는 뒤로 걷기)
      if (currentVelocity > 0) isDecelerating = true; // 전진 중 후진 키 누르면 감속 효과
      currentVelocity -= acceleration * delta;
      if (currentVelocity < -maxSpeed * 0.5) currentVelocity = -maxSpeed * 0.5;
    } else {
      // 직진 외의 상황 (입력이 없거나 직진+회전 시) 자연 감속
      if (currentVelocity > 0) {
        // 회전 중이면 감속(브레이크)을 약간 덜 받게 조정하거나 동일하게 적용 (사용자 요청: 감속폭 큼)
        const activeDecelerate = (turnInput !== 0) ? deceleration * 0.8 : deceleration;
        currentVelocity -= activeDecelerate * delta;
        isDecelerating = true;
        
        if (currentVelocity < 0) currentVelocity = 0;
      } else if (currentVelocity < 0) {
        currentVelocity += deceleration * delta;
        if (currentVelocity > 0) currentVelocity = 0;
      }
    }

    // 스토어에 상태 전달 (렌더러에서 이펙트를 표시하기 위함)
    useSnowballStore.getState().setPhysicsState(
      isAccelerating, 
      isDecelerating && Math.abs(currentVelocity) > 0.5
    );
    useSnowballStore.getState().setCurrentVelocity(currentVelocity);

    // 최종 속도 합산 (전진 방향)
    const finalVelocity = currentVelocity;

    _moveVec.set(0, 0, -1).applyEuler(_rotationEuler); // 무조건 바라보는 방향 기준
    _moveVec.projectOnPlane(ctrl.up).normalize();

    const targetVelocity = _moveVec.multiplyScalar(finalVelocity * delta);

    _camGaze.set(0, 0, -1).applyEuler(_rotationEuler);
    _forward.copy(_camGaze);
    _forward.projectOnPlane(ctrl.up).normalize();

    _rotationMatrix.lookAt(_forward, _zero, ctrl.up);
    _targetQuat.setFromRotationMatrix(_rotationMatrix);

    ctrl.move(targetVelocity, delta, _targetQuat);
  });
};
