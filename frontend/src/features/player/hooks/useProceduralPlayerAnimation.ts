import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { COLLISION_GROUPS } from '@/global/constants';
import { createSurfaceQueryContext, PhysicsService } from '@/global/utils/PhysicsService';
import { visualAnimationInterval } from '../visualAnimationLod';
import type { RemoteAvatarVisualState } from '../remoteAvatarCulling';

type CurveKey = readonly [phase: number, value: number];

type ProceduralPlayerAnimationOptions = {
  rootRef: RefObject<THREE.Group | null>;
  slimeRef: RefObject<THREE.Group | null>;
  faceRef: RefObject<THREE.Group | null>;
  motionSpeedRef: RefObject<number>;
  jumpMotionRef?: RefObject<{ readonly isGrounded: boolean; verticalVelocity: number } | null>;
  bodyHalfHeight: number;
  colliderBottom: number;
  isDead?: boolean;
  resetKey?: string | number;
  sampleGround?: boolean;
  visualLod?: boolean;
  visualStateRef?: RefObject<RemoteAvatarVisualState>;
};

const HOP_HEIGHT = 0.4;
const BASE_HOP_CYCLES_PER_SECOND = 1.8;
const DISTANCE_HOP_CYCLES_PER_UNIT = 0.13;
const MAX_VISUAL_SLOPE = THREE.MathUtils.degToRad(28);
const GROUND_SEARCH_HEIGHT = 2;
const GROUND_SEARCH_DISTANCE = 5;
// Model placement must use the same solid support surfaces as player movement.
const VISUAL_SUPPORT_GROUPS = COLLISION_GROUPS.GROUND_RAY_FILTER | (COLLISION_GROUPS.OBSTACLE >>> 16);

const HOP_CURVE: readonly CurveKey[] = [
  [0, 0],
  [0.12, 0],
  [0.3, 0.72],
  [0.46, 1],
  [0.58, 0.96],
  [0.78, 0.55],
  [0.94, 0.04],
  [1, 0],
];

const STRETCH_CURVE: readonly CurveKey[] = [
  [0, 0.72],
  [0.08, 0.78],
  [0.14, 0.86],
  [0.3, 1.18],
  [0.46, 1.02],
  [0.68, 1.1],
  [0.9, 1.16],
  [1, 0.72],
];

const _worldPosition = new THREE.Vector3();
const _worldUp = new THREE.Vector3();
const _downDirection = new THREE.Vector3();
const _searchOrigin = new THREE.Vector3();
const _surfaceNormal = new THREE.Vector3();
const _slopeAxis = new THREE.Vector3();
const _localGroundPoint = new THREE.Vector3();
const _localGroundNormal = new THREE.Vector3();
const _targetPosition = new THREE.Vector3();
const _worldQuaternion = new THREE.Quaternion();
const _inverseWorldQuaternion = new THREE.Quaternion();
const _slopeClampQuaternion = new THREE.Quaternion();
const _targetSlopeQuaternion = new THREE.Quaternion();
const _localUp = new THREE.Vector3(0, 1, 0);
const _deathTilt = new THREE.Quaternion();
const _deathTiltAxis = new THREE.Vector3(0, 0, 1);

function sampleCurve(keys: readonly CurveKey[], phase: number) {
  for (let index = 1; index < keys.length; index += 1) {
    const previous = keys[index - 1];
    const next = keys[index];
    if (!previous || !next || phase > next[0]) continue;

    const range = Math.max(next[0] - previous[0], 0.0001);
    const linearT = THREE.MathUtils.clamp((phase - previous[0]) / range, 0, 1);
    const smoothT = linearT * linearT * (3 - 2 * linearT);
    return THREE.MathUtils.lerp(previous[1], next[1], smoothT);
  }
  return keys[keys.length - 1]?.[1] ?? 0;
}

export function useProceduralPlayerAnimation({
  rootRef,
  slimeRef,
  faceRef,
  motionSpeedRef,
  jumpMotionRef,
  bodyHalfHeight,
  colliderBottom,
  isDead = false,
  resetKey = 0,
  sampleGround = true,
  visualLod = false,
  visualStateRef,
}: ProceduralPlayerAnimationOptions) {
  const { world: rapierWorld } = useRapier();
  const phaseRef = useRef(0);
  const visualElapsed = useRef(0);
  const motionBlendRef = useRef(0);
  const wasMovingRef = useRef(false);
  const previousHopRef = useRef(0);
  const visualHopRef = useRef(0);
  const wasAirborneRef = useRef(false);
  const landingSquashRef = useRef(0);
  const fallSpeedRef = useRef(0);
  const hasGroundSampleRef = useRef(false);
  const groundPointRef = useRef(new THREE.Vector3());
  const groundNormalRef = useRef(new THREE.Vector3(0, 1, 0));
  const groundQuery = useRef(createSurfaceQueryContext());
  const deathPoseRef = useRef<{
    elapsed: number;
    position: THREE.Vector3;
    rotation: THREE.Quaternion;
    scale: THREE.Vector3;
  } | null>(null);

  useLayoutEffect(() => {
    phaseRef.current = visualElapsed.current = motionBlendRef.current = previousHopRef.current = visualHopRef.current = 0;
    landingSquashRef.current = fallSpeedRef.current = 0;
    wasMovingRef.current = wasAirborneRef.current = hasGroundSampleRef.current = false;
    deathPoseRef.current = null;
    const slime = slimeRef.current;
    if (slime) {
      slime.position.set(0, colliderBottom + bodyHalfHeight, 0);
      slime.quaternion.identity();
      slime.scale.setScalar(1);
    }
    if (rootRef.current) rootRef.current.visible = true;
    if (faceRef.current) { faceRef.current.position.y = 0; faceRef.current.scale.y = 1; }
  }, [resetKey, rootRef, slimeRef, faceRef, colliderBottom, bodyHalfHeight]);

  useFrame((state, delta) => {
    const root = rootRef.current;
    const slime = slimeRef.current;
    if (!root || !slime || delta <= 0) return;
    if (visualLod && !isDead) {
      visualElapsed.current += delta;
      const model = root.matrixWorld.elements, camera = state.camera.matrixWorld.elements;
      const dx = model[12] - camera[12], dy = model[13] - camera[13], dz = model[14] - camera[14];
      const interval = Math.max(visualAnimationInterval(dx * dx + dy * dy + dz * dz), visualStateRef?.current.animationInterval ?? 0);
      if (visualElapsed.current < interval) return;
      delta = Math.min(visualElapsed.current, 0.1);
      visualElapsed.current = 0;
    } else visualElapsed.current = 0;

    if (isDead) {
      // 사망 시 현재 점프·경사 자세 유지
      const previousPose = deathPoseRef.current ?? {
        elapsed: 0,
        position: slime.position.clone(),
        rotation: slime.quaternion.clone(),
        scale: slime.scale.clone(),
      };
      const pose = { ...previousPose, elapsed: previousPose.elapsed + delta };
      deathPoseRef.current = pose;
      // 조명 부모를 남기고 모델만 숨김
      root.visible = pose.elapsed < 1.2;
      const collapse = THREE.MathUtils.smoothstep(pose.elapsed, 0, 0.45);
      const settle = THREE.MathUtils.smoothstep(pose.elapsed, 0.15, 0.8);
      slime.scale.set(
        pose.scale.x * (1 + 0.2 * collapse),
        pose.scale.y * (1 - 0.48 * collapse),
        pose.scale.z * (1 + 0.12 * collapse),
      );
      _deathTilt.setFromAxisAngle(_deathTiltAxis, -0.32 * settle);
      slime.quaternion.copy(pose.rotation).multiply(_deathTilt);
      // 행성 어느 면에서나 캐릭터의 국소 표면 법선 기준으로 눕힘
      _targetPosition.set(0, -bodyHalfHeight * pose.scale.y * 0.35 * collapse, 0)
        .applyQuaternion(pose.rotation);
      slime.position.copy(pose.position).add(_targetPosition);
      if (faceRef.current) faceRef.current.scale.y = 1 - 0.85 * collapse;
      return;
    }

    if (deathPoseRef.current) {
      root.visible = true;
      deathPoseRef.current = null;
      slime.position.set(0, colliderBottom + bodyHalfHeight, 0);
      slime.quaternion.identity();
      slime.scale.setScalar(1);
      if (faceRef.current) faceRef.current.scale.y = 1;
      phaseRef.current = 0;
      motionBlendRef.current = 0;
      wasMovingRef.current = false;
      previousHopRef.current = 0;
      hasGroundSampleRef.current = false;
    }
    const jumpMotion = jumpMotionRef?.current;
    const airborne = jumpMotion ? !jumpMotion.isGrounded : false;
    const verticalVelocity = jumpMotion?.verticalVelocity ?? 0;
    if (wasAirborneRef.current && !airborne) {
      phaseRef.current = 0;
      landingSquashRef.current = THREE.MathUtils.clamp(fallSpeedRef.current / 45, 0.08, 0.26);
    }
    wasAirborneRef.current = airborne;
    fallSpeedRef.current = airborne ? Math.max(0, -verticalVelocity) : 0;
    landingSquashRef.current = THREE.MathUtils.damp(landingSquashRef.current, 0, 12, delta);

    const movementSpeed = Math.max(0, motionSpeedRef.current);
    const targetMotionBlend = airborne ? 0 : THREE.MathUtils.clamp(movementSpeed / 1.5, 0, 1);
    const isMoving = targetMotionBlend > 0.04;
    if (isMoving && !wasMovingRef.current) phaseRef.current = 0;
    wasMovingRef.current = isMoving;

    motionBlendRef.current = THREE.MathUtils.damp(
      motionBlendRef.current,
      targetMotionBlend,
      targetMotionBlend > motionBlendRef.current ? 10 : 7,
      delta,
    );

    const blend = motionBlendRef.current;
    const phaseAdvance = BASE_HOP_CYCLES_PER_SECOND * delta
      + movementSpeed * delta * DISTANCE_HOP_CYCLES_PER_UNIT;
    if (!airborne) phaseRef.current = (phaseRef.current + phaseAdvance) % 1;

    const hopShape = sampleCurve(HOP_CURVE, phaseRef.current);
    const stretchShape = sampleCurve(STRETCH_CURVE, phaseRef.current);
    const idleBreath = Math.sin(state.clock.elapsedTime * 2.6) * 0.014 * (1 - blend);
    visualHopRef.current = THREE.MathUtils.damp(
      visualHopRef.current, airborne ? 0 : hopShape * HOP_HEIGHT * blend, 22, delta,
    );
    const hopOffset = visualHopRef.current;
    const airStretch = 1 + THREE.MathUtils.clamp(verticalVelocity / 60, -0.06, 0.2);
    const targetScaleY = (airborne ? airStretch : THREE.MathUtils.lerp(1, stretchShape, blend))
      + idleBreath - landingSquashRef.current;
    const targetScaleXZ = THREE.MathUtils.clamp(1 / Math.sqrt(targetScaleY), 0.9, 1.2);

    let surfaceInfo = null;
    if (sampleGround && !airborne) {
      root.updateWorldMatrix(true, false);
      root.getWorldPosition(_worldPosition);
      _worldUp.copy(_worldPosition).normalize();
      if (_worldUp.lengthSq() < 0.000001) _worldUp.set(0, 1, 0);
      _searchOrigin.copy(_worldPosition).addScaledVector(_worldUp, GROUND_SEARCH_HEIGHT);
      _downDirection.copy(_worldUp).negate();

      surfaceInfo = PhysicsService.getSurfaceInfoInto(
        rapierWorld,
        _searchOrigin,
        _downDirection,
        GROUND_SEARCH_DISTANCE,
        groundQuery.current,
        undefined,
        VISUAL_SUPPORT_GROUPS,
      );
    }

    if (surfaceInfo) {
      _surfaceNormal.copy(surfaceInfo.hitNormal).normalize();
      if (_surfaceNormal.dot(_worldUp) < 0) _surfaceNormal.negate();

      const slopeAngle = _worldUp.angleTo(_surfaceNormal);
      if (slopeAngle > MAX_VISUAL_SLOPE) {
        _slopeAxis.crossVectors(_worldUp, _surfaceNormal).normalize();
        if (_slopeAxis.lengthSq() > 0.000001) {
          _slopeClampQuaternion.setFromAxisAngle(_slopeAxis, MAX_VISUAL_SLOPE);
          _surfaceNormal.copy(_worldUp).applyQuaternion(_slopeClampQuaternion);
        }
      }

      if (!hasGroundSampleRef.current) {
        groundPointRef.current.copy(surfaceInfo.hitPoint);
        groundNormalRef.current.copy(_surfaceNormal);
        hasGroundSampleRef.current = true;
      } else {
        const pointAlpha = 1 - Math.exp(-24 * delta);
        const normalAlpha = 1 - Math.exp(-10 * delta);
        groundPointRef.current.lerp(surfaceInfo.hitPoint, pointAlpha);
        groundNormalRef.current.lerp(_surfaceNormal, normalAlpha).normalize();
      }

      _localGroundPoint.copy(groundPointRef.current);
      root.worldToLocal(_localGroundPoint);
      // A smoothed sample from lower terrain must not pull the body into a newly landed-on rock.
      _localGroundPoint.y = Math.max(colliderBottom, _localGroundPoint.y);
      root.getWorldQuaternion(_worldQuaternion);
      _inverseWorldQuaternion.copy(_worldQuaternion).invert();
      _localGroundNormal.copy(groundNormalRef.current).applyQuaternion(_inverseWorldQuaternion).normalize();
    } else {
      _localGroundPoint.set(0, colliderBottom, 0);
      _localGroundNormal.set(0, 1, 0);
      hasGroundSampleRef.current = false;
    }

    _targetSlopeQuaternion.setFromUnitVectors(_localUp, _localGroundNormal);
    slime.quaternion.slerp(_targetSlopeQuaternion, 1 - Math.exp(-12 * delta));

    _targetPosition
      .copy(_localGroundPoint)
      .addScaledVector(_localGroundNormal, bodyHalfHeight * targetScaleY + hopOffset);
    slime.position.x = THREE.MathUtils.damp(slime.position.x, _targetPosition.x, 22, delta);
    slime.position.y = THREE.MathUtils.damp(slime.position.y, _targetPosition.y, 22, delta);
    slime.position.z = THREE.MathUtils.damp(slime.position.z, _targetPosition.z, 22, delta);
    slime.scale.x = THREE.MathUtils.damp(slime.scale.x, targetScaleXZ, 24, delta);
    slime.scale.y = THREE.MathUtils.damp(slime.scale.y, targetScaleY, 24, delta);
    slime.scale.z = THREE.MathUtils.damp(slime.scale.z, targetScaleXZ, 24, delta);

    const face = faceRef.current;
    if (face) {
      const hopVelocity = (hopOffset - previousHopRef.current) / delta;
      const targetEyeLag = THREE.MathUtils.clamp(-hopVelocity * 0.035, -0.09, 0.09);
      face.position.y = THREE.MathUtils.damp(face.position.y, targetEyeLag, 14, delta);
    }
    previousHopRef.current = hopOffset;
  });
}
