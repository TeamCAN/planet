import type { World } from "koota";
import * as THREE from "three";
import { IsPlayer } from "@/core/traits/IsPlayer";
import { CharacterRef } from "@/core/traits/CharacterRef";
import { SnowballRef } from "@/core/traits/SnowballRef";
import { snowballSettings } from "@/features/snowball/constants";
import { useSnowballStore } from "@/features/snowball/stores/useSnowballStore";
import { PhysicsService } from "@/global/utils/PhysicsService";
import { World as RapierWorld } from "@react-three/rapier/node_modules/@dimforge/rapier3d-compat";
import { COLLISION_GROUPS } from "@/global/constants";

const _playerPos = new THREE.Vector3();
const _playerUp = new THREE.Vector3();
const _playerRotation = new THREE.Quaternion();
const _horizontalOffset = new THREE.Vector3();
const _intendedPos = new THREE.Vector3();
const _downDirection = new THREE.Vector3();
const _searchOrigin = new THREE.Vector3();

// 눈덩이 시스템 상태 (거리 계산용)
let lastPosition: THREE.Vector3 | null = null;
let distanceTraveled = 0;

export const updateSnowballSystem = (world: World, rapierWorld: RapierWorld) => {
    // 1. 플레이어 정보 획득
    let hasPlayer = false;
    world.query(IsPlayer, CharacterRef).updateEach(([, ctrl]) => {
        if (ctrl.targetTranslation) {
            _playerPos.set(ctrl.targetTranslation.x, ctrl.targetTranslation.y, ctrl.targetTranslation.z);
        } else {
            _playerPos.copy(ctrl.position as THREE.Vector3);
        }
        _playerUp.copy(ctrl.up);
        _playerRotation.copy(ctrl.rigidBody.rotation() as unknown as THREE.Quaternion);
        hasPlayer = true;
    });

    if (!hasPlayer) return;

    // 2. 눈덩이 상태 업데이트
    world.query(SnowballRef).updateEach(([snowball]) => {
        const rb = snowball.rigidBody;
        if (!rb) return;

        const currentRadius = useSnowballStore.getState().radius;

        // 플레이어 정면 오프셋 계산
        const zOffset = snowballSettings.pushOffset + currentRadius;
        _horizontalOffset.set(0, 0, zOffset).applyQuaternion(_playerRotation);
        _intendedPos.copy(_playerPos).add(_horizontalOffset);

        // 지면 찾기 (충돌 그룹 필터링 적용: GROUND만 감지)
        _downDirection.copy(_playerUp).negate();
        _searchOrigin.copy(_intendedPos).add(_playerUp.clone().multiplyScalar(5));

        const surfaceInfo = PhysicsService.getSurfaceInfo(
            rapierWorld,
            _searchOrigin,
            _downDirection,
            15,
            rb,
            COLLISION_GROUPS.GROUND
        );

        let targetPos: THREE.Vector3;
        if (surfaceInfo) {
            targetPos = surfaceInfo.hitPoint.clone().add(surfaceInfo.hitNormal.clone().multiplyScalar(currentRadius));
        } else {
            targetPos = _intendedPos.clone();
        }

        // 물리 객체 이동
        rb.setNextKinematicTranslation(targetPos);
        rb.setNextKinematicRotation(_playerRotation);

        // 성장 로직
        if (lastPosition) {
            const dist = targetPos.distanceTo(lastPosition);
            if (dist > 0.001) {
                distanceTraveled += dist;
                const newRadius = Math.min(
                    snowballSettings.initialRadius + distanceTraveled * snowballSettings.growthFactor,
                    snowballSettings.maxRadius
                );

                if (newRadius !== currentRadius) {
                    useSnowballStore.getState().setRadius(newRadius);
                }
            }
        }

        if (!lastPosition) lastPosition = new THREE.Vector3();
        lastPosition.copy(targetPos);
    });
};
